/**
 * Run one calendar sync at a time per connection, without losing a notification that arrives
 * while a sync is already running.
 *
 * The old rule was "take a 5-second lock; if it is held, skip". Two things went wrong with that:
 *
 * - A notification that arrived while the lock was held was thrown away. If the change it
 *   announced happened after the running sync had already fetched from Google, nothing picked it
 *   up until the next notification or the 15-minute catch-up sweep. On a busy webinar invite the
 *   last RSVP of every burst waited for that sweep.
 * - The lock expired after 5 seconds whether or not the sync had finished, and it was never
 *   released early. A long sync could overlap a second one; a short sync kept blocking for the
 *   rest of the 5 seconds.
 *
 * Now a notification that finds the lock held leaves a "pending" mark instead of vanishing, and
 * the sync that holds the lock runs once more after it finishes if that mark is set. The lock is
 * kept alive while the sync runs and released the moment it ends.
 *
 * Deliberately dependency-free (no Redis, env or logger), like `reconcile.ts`, so the ordering
 * rules can be tested without booting a config.
 */
export interface SyncLockStore {
  /** Take the lock. Returns a token that proves ownership, or null when someone else holds it. */
  acquire(connectionId: string, ttlSeconds: number): Promise<string | null>;
  /** Push the expiry out, only if we still own the lock. */
  extend(connectionId: string, token: string, ttlSeconds: number): Promise<boolean>;
  /** Let go of the lock, only if we still own it. */
  release(connectionId: string, token: string): Promise<void>;
  /** Record that a change was announced while a sync was running. */
  markPending(connectionId: string): Promise<void>;
  /** Read and clear the pending mark. */
  takePending(connectionId: string): Promise<boolean>;
}

export interface ExclusiveSyncOptions {
  /** How many back-to-back passes one job may run before handing the rest to a new job. */
  maxPasses?: number;
  /** Called when `maxPasses` is reached and more changes are still pending. */
  onOverflow?: (connectionId: string) => Promise<void>;
}

export interface ExclusiveSyncResult {
  /** `deferred`: another sync holds the lock and has been told to run again. */
  outcome: 'ran' | 'deferred';
  passes: number;
}

const DEFAULT_MAX_PASSES = 5;

export async function runExclusiveSync(
  store: SyncLockStore,
  connectionId: string,
  ttlSeconds: number,
  run: () => Promise<void>,
  options: ExclusiveSyncOptions = {},
): Promise<ExclusiveSyncResult> {
  const maxPasses = Math.max(1, options.maxPasses ?? DEFAULT_MAX_PASSES);
  let passes = 0;

  for (;;) {
    let token = await store.acquire(connectionId, ttlSeconds);

    if (!token) {
      if (passes > 0) {
        // We released the lock and someone took it afterwards. Their fetch starts after ours
        // ended, so it covers whatever the pending mark was about.
        return { outcome: 'ran', passes };
      }
      await store.markPending(connectionId);
      // The holder may have finished between our failed attempt and the mark, in which case
      // nobody is left to read it. One more attempt closes that gap: either we get the lock and
      // do the work ourselves, or the holder is still running and will see the mark.
      token = await store.acquire(connectionId, ttlSeconds);
      if (!token) return { outcome: 'deferred', passes };
    }

    // Everything announced up to now is covered by the fetch this pass is about to make.
    await store.takePending(connectionId);

    const heartbeatMs = Math.max(1000, Math.floor((ttlSeconds * 1000) / 2));
    const owned = token;
    const heartbeat = setInterval(() => {
      store.extend(connectionId, owned, ttlSeconds).catch(() => undefined);
    }, heartbeatMs);
    heartbeat.unref?.();

    try {
      await run();
      passes += 1;
    } finally {
      clearInterval(heartbeat);
      // A failed release only means the lock lapses on its own TTL a little later.
      await store.release(connectionId, owned).catch(() => undefined);
    }

    if (!(await store.takePending(connectionId))) return { outcome: 'ran', passes };

    if (passes >= maxPasses) {
      // A very busy calendar: stop hogging this worker slot and let a fresh job continue.
      await store.markPending(connectionId);
      if (options.onOverflow) await options.onOverflow(connectionId);
      return { outcome: 'ran', passes };
    }
  }
}
