import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import type { SyncLockStore } from './exclusiveSync';

/** Long enough to outlive any single sync; the mark is cleared as soon as a sync starts. */
const PENDING_TTL_SECONDS = 3600;

// Only the owner may release or extend: a sync whose lock already lapsed must not delete the
// lock a newer sync has since taken.
const RELEASE_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
const EXTEND_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('expire', KEYS[1], ARGV[2]) else return 0 end";

/** Returns an ownership token, or null when the lock is already held. */
export async function acquireLock(connectionId: string, ttlSeconds: number): Promise<string | null> {
  const token = randomUUID();
  const result = await redis.set(REDIS_KEYS.lock(connectionId), token, 'EX', ttlSeconds, 'NX');
  return result === 'OK' ? token : null;
}

export async function extendLock(connectionId: string, token: string, ttlSeconds: number): Promise<boolean> {
  const result = await redis.eval(EXTEND_SCRIPT, 1, REDIS_KEYS.lock(connectionId), token, String(ttlSeconds));
  return result === 1;
}

export async function releaseLock(connectionId: string, token: string): Promise<void> {
  await redis.eval(RELEASE_SCRIPT, 1, REDIS_KEYS.lock(connectionId), token);
}

export async function markSyncPending(connectionId: string): Promise<void> {
  await redis.set(REDIS_KEYS.syncPending(connectionId), '1', 'EX', PENDING_TTL_SECONDS);
}

export async function takeSyncPending(connectionId: string): Promise<boolean> {
  return (await redis.del(REDIS_KEYS.syncPending(connectionId))) > 0;
}

export const syncLockStore: SyncLockStore = {
  acquire: acquireLock,
  extend: extendLock,
  release: releaseLock,
  markPending: markSyncPending,
  takePending: takeSyncPending,
};
