import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { redis } from '../queue/connection';
import { closeQueues } from '../queue/queues';
import { convertAccountTemplatesToSetups } from '../domain/callSetupMigration';

const app: FastifyInstance = buildApp({ logger });
let shuttingDown = false;

/**
 * Stop accepting HTTP requests, close BullMQ's queue connections and release Redis. The hard
 * timeout is a last resort: with every resource closed the process should exit on its own.
 */
async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'API shutting down');

  const force = setTimeout(() => {
    logger.error({ timeoutMs: env.SHUTDOWN_TIMEOUT_MS }, 'API shutdown timed out');
    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);
  force.unref();

  try {
    try {
      await app.close();
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'API close failed');
    }
    await closeQueues();
    try {
      await redis.quit();
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Redis close failed');
    }
    clearTimeout(force);
    logger.info('API shut down');
    process.exitCode = exitCode;
  } catch (err) {
    clearTimeout(force);
    logger.error({ err: (err as Error).message }, 'API shutdown failed');
    process.exit(1);
  }
}

async function main(): Promise<void> {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    logger.info({ port: env.PORT }, 'ingestion API listening');
    // One-time: after-call templates move off Google accounts into setups. Calls that are not
    // converted keep working the old way, so a failure here is logged and retried next start.
    convertAccountTemplatesToSetups().catch((err) => {
      logger.error({ err: (err as Error).message }, 'after-call setup conversion failed');
    });
  } catch (err) {
    logger.error({ err: (err as Error).message }, 'failed to start API');
    await shutdown('startup-failure', 1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

void main();
