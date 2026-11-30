import { Queue } from 'bullmq';
import { redis } from './connection';
import { QUEUE_NAMES } from '../config/constants';
import { env } from '../config/env';

export const syncQueue = new Queue(QUEUE_NAMES.sync, {
  connection: redis,
  defaultJobOptions: {
    attempts: env.SYNC_RETRY_ATTEMPTS,
    backoff: { type: 'exponential', delay: env.SYNC_BACKOFF_DELAY_MS },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});

export const listSegmentQueue = new Queue(QUEUE_NAMES.listSegment, {
  connection: redis,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 500,
    removeOnFail: 1000,
  },
});

export const emailVerifyQueue = new Queue(QUEUE_NAMES.emailVerify, {
  connection: redis,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 500,
    removeOnFail: 1000,
  },
});

/** Stop accepting new work and let BullMQ release the queue's internal connections. */
export async function closeQueues(): Promise<void> {
  await Promise.allSettled([
    syncQueue.close(),
    listSegmentQueue.close(),
    emailVerifyQueue.close(),
  ]);
}
