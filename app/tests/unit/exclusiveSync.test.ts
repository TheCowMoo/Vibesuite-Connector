import { describe, expect, it } from 'vitest';
import { runExclusiveSync, type SyncLockStore } from '../../src/domain/exclusiveSync';

/** In-memory stand-in for the Redis lock: one owner token and one pending mark per connection. */
function memoryStore() {
  const owner = new Map<string, string>();
  const pending = new Set<string>();
  let next = 0;
  const store: SyncLockStore = {
    async acquire(id) {
      if (owner.has(id)) return null;
      const token = `t${++next}`;
      owner.set(id, token);
      return token;
    },
    async extend(id, token) {
      return owner.get(id) === token;
    },
    async release(id, token) {
      if (owner.get(id) === token) owner.delete(id);
    },
    async markPending(id) {
      pending.add(id);
    },
    async takePending(id) {
      return pending.delete(id);
    },
  };
  return { store, owner, pending };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('runExclusiveSync', () => {
  it('runs once and frees the lock straight away', async () => {
    const { store, owner } = memoryStore();
    let runs = 0;
    const out = await runExclusiveSync(store, 'c1', 5, async () => {
      runs += 1;
    });
    expect(out).toEqual({ outcome: 'ran', passes: 1 });
    expect(runs).toBe(1);
    // The old lock stayed held for its full TTL; a notification one second later was skipped.
    expect(owner.has('c1')).toBe(false);
  });

  /*
   * The bug this replaces: a notification that arrived during a sync was skipped, so the change it
   * announced waited for the 15-minute catch-up sweep.
   */
  it('re-runs when a notification arrives while a sync is in flight', async () => {
    const { store } = memoryStore();
    const gate = deferred();
    let runs = 0;

    const first = runExclusiveSync(store, 'c1', 5, async () => {
      runs += 1;
      if (runs === 1) await gate.promise;
    });
    await Promise.resolve();
    await Promise.resolve();

    const second = await runExclusiveSync(store, 'c1', 5, async () => {
      throw new Error('the second job must not sync while the first holds the lock');
    });
    expect(second).toEqual({ outcome: 'deferred', passes: 0 });

    gate.resolve();
    expect(await first).toEqual({ outcome: 'ran', passes: 2 });
    expect(runs).toBe(2);
  });

  it('does the work itself when the holder finished just before the mark was left', async () => {
    const { store, owner } = memoryStore();
    // The first attempt sees the lock held; by the second attempt the holder has let go.
    owner.set('c1', 'other');
    const realMark = store.markPending;
    store.markPending = async (id) => {
      await realMark(id);
      owner.delete(id);
    };
    let runs = 0;
    const out = await runExclusiveSync(store, 'c1', 5, async () => {
      runs += 1;
    });
    expect(out).toEqual({ outcome: 'ran', passes: 1 });
    expect(runs).toBe(1);
  });

  it('frees the lock when the sync throws, so the retry is not blocked', async () => {
    const { store, owner } = memoryStore();
    await expect(
      runExclusiveSync(store, 'c1', 5, async () => {
        throw new Error('GHL 502');
      }),
    ).rejects.toThrow('GHL 502');
    expect(owner.has('c1')).toBe(false);
  });

  it('hands over to a new job instead of looping forever on a very busy calendar', async () => {
    const { store, pending } = memoryStore();
    const overflowed: string[] = [];
    let runs = 0;
    const out = await runExclusiveSync(
      store,
      'c1',
      5,
      async () => {
        runs += 1;
        pending.add('c1'); // a new change is announced during every pass
      },
      { maxPasses: 3, onOverflow: async (id) => void overflowed.push(id) },
    );
    expect(out).toEqual({ outcome: 'ran', passes: 3 });
    expect(runs).toBe(3);
    expect(overflowed).toEqual(['c1']);
    expect(pending.has('c1')).toBe(true);
  });

  it('keeps connections independent', async () => {
    const { store, owner } = memoryStore();
    owner.set('busy', 'other');
    let ran = false;
    const out = await runExclusiveSync(store, 'free', 5, async () => {
      ran = true;
    });
    expect(out.outcome).toBe('ran');
    expect(ran).toBe(true);
  });
});
