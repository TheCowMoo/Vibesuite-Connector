import { Worker } from 'bullmq';
import type { Server } from 'node:http';
import { redis } from '../queue/connection';
import { QUEUE_NAMES } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { inc } from '../lib/metrics';
import { startMetricsServer } from '../lib/metricsServer';
import { processSync } from './pipeline';
import { processListSegmentation } from './listSegment';
import { processListVerification } from './emailVerification';
import type { EmailVerifyJobData, ListSegmentJobData, SyncJobData } from '../queue/jobs/types';
import { startWatchRenewal } from '../scheduler/renewal';
import { startAttendancePolling } from '../scheduler/attendance';
import { startCampaignScheduler } from '../scheduler/campaigns';
import { startInviteScheduler } from '../scheduler/invites';
import { startDigestScheduler } from '../scheduler/digest';
import { startReconciliation } from '../scheduler/reconcile';
import type { SchedulerHandle } from '../scheduler/handle';

const workers: Worker[] = [];
const schedulers: SchedulerHandle[] = [];
let metricsServer: Server | undefined;
let shuttingDown = false;

/**
 * Stop in-process schedulers first (so no new ticks/campaign batches start), then let BullMQ stop
 * fetching and finish active jobs. Redis is released only after every worker has closed.
 */
async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'worker shutting down');

  const force = setTimeout(() => {
    logger.error({ timeoutMs: env.SHUTDOWN_TIMEOUT_MS }, 'worker shutdown timed out');
    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);
  force.unref();

  try {
    await Promise.all(schedulers.map((scheduler) => scheduler.stop()));
    await Promise.all(workers.map((worker) => worker.close()));

    if (metricsServer) {
      const server = metricsServer;
      metricsServer = undefined;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    try {
      await redis.quit();
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Redis close failed');
    }

    clearTimeout(force);
    logger.info('worker shut down');
    process.exitCode = exitCode;
  } catch (err) {
    clearTimeout(force);
    logger.error({ err: (err as Error).message }, 'worker shutdown failed');
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const worker = new Worker<SyncJobData>(
    QUEUE_NAMES.sync,
    async (job) => {
      await processSync(job.data.connectionId);
    },
    { connection: redis, concurrency: env.WORKER_CONCURRENCY }
  );
  workers.push(worker);

  worker.on('completed', (job) => logger.info({ jobId: job.id, connectionId: job.data.connectionId }, 'sync job completed'));
  worker.on('failed', (job, err) => {
    inc('sync_errors_total');
    logger.error({ jobId: job?.id, connectionId: job?.data?.connectionId, err: err.message }, 'sync job failed');
  });

  const listSegmentWorker = new Worker<ListSegmentJobData>(
    QUEUE_NAMES.listSegment,
    async (job) => {
      await processListSegmentation(job.data.listId, job.data.runId);
    },
    {
      connection: redis,
      concurrency: env.LIST_SEGMENT_JOB_CONCURRENCY,
      // A 500-row AI batch can take longer than BullMQ's default 30s lock.
      lockDuration: 120000,
    }
  );
  workers.push(listSegmentWorker);

  listSegmentWorker.on('completed', (job) =>
    logger.info({ jobId: job.id, listId: job.data.listId }, 'list segmentation completed')
  );
  listSegmentWorker.on('failed', (job, err) =>
    logger.error({ jobId: job?.id, listId: job?.data?.listId, err: err.message }, 'list segmentation job failed')
  );

  const emailVerifyWorker = new Worker<EmailVerifyJobData>(
    QUEUE_NAMES.emailVerify,
    async (job) => {
      await processListVerification(job.data.listId, job.data.runId);
    },
    {
      connection: redis,
      concurrency: 1,
      // A large list can spend several minutes in GHL calls; keep the BullMQ lock alive.
      lockDuration: 120000,
    }
  );
  workers.push(emailVerifyWorker);

  emailVerifyWorker.on('completed', (job) =>
    logger.info({ jobId: job.id, listId: job.data.listId }, 'list email verification completed')
  );
  emailVerifyWorker.on('failed', (job, err) =>
    logger.error({ jobId: job?.id, listId: job?.data?.listId, err: err.message }, 'list email verification job failed')
  );

  schedulers.push(
    startWatchRenewal(),
    startAttendancePolling(),
    startCampaignScheduler(),
    startInviteScheduler(),
    startDigestScheduler(),
  );
  const reconcile = startReconciliation();
  if (reconcile) schedulers.push(reconcile);

  if (env.METRICS_PORT > 0) {
    metricsServer = startMetricsServer(env.METRICS_PORT);
  }

  // Register after the resources exist so a signal during startup cannot race a half-built runtime.
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  logger.info('sync worker started (multi-tenant, incl. watch renewal + reconcile + metrics)');
}

main().catch((err) => {
  logger.error({ err: (err as Error).message }, 'worker startup failed');
  void shutdown('startup-failure', 1);
});

