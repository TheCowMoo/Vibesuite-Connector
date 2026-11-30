import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { startIntervalScheduler } from '../../src/scheduler/handle';
import { logger } from '../../src/lib/logger';

const loggerError = logger.error as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('startIntervalScheduler', () => {
  it('runs immediately and then on the interval', async () => {
    const tick = vi.fn().mockResolvedValue(undefined);
    const handle = startIntervalScheduler({
      name: 'test',
      intervalMs: 1000,
      runImmediately: true,
      tick,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).toHaveBeenCalledTimes(2);
    await handle.stop();
  });

  it('never overlaps a tick with the next interval', async () => {
    let resolveTick: (() => void) | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const tick = vi.fn(() => {
      markStarted?.();
      return new Promise<void>((resolve) => { resolveTick = resolve; });
    });
    const handle = startIntervalScheduler({
      name: 'test',
      intervalMs: 1000,
      runImmediately: true,
      tick,
    });

    await started;
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(tick).toHaveBeenCalledTimes(1);

    resolveTick?.();
    await handle.stop();
  });

  it('stop prevents future ticks and waits for the in-flight one', async () => {
    let resolveTick: (() => void) | undefined;
    const tick = vi.fn(() => new Promise<void>((resolve) => { resolveTick = resolve; }));
    const handle = startIntervalScheduler({
      name: 'test',
      intervalMs: 1000,
      runImmediately: true,
      tick,
    });

    let stopped = false;
    const stopping = handle.stop().then(() => { stopped = true; });
    await Promise.resolve();
    expect(stopped).toBe(false);

    resolveTick?.();
    await stopping;
    expect(stopped).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('logs a rejected tick instead of rejecting shutdown', async () => {
    const tick = vi.fn().mockRejectedValue(new Error('boom'));
    const handle = startIntervalScheduler({
      name: 'test',
      intervalMs: 1000,
      runImmediately: true,
      tick,
    });

    await vi.advanceTimersByTimeAsync(0);
    await expect(handle.stop()).resolves.toBeUndefined();
    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({ scheduler: 'test', err: 'boom' }),
      'scheduler tick failed',
    );
  });
});
