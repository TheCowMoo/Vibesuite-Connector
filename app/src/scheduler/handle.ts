import { logger } from '../lib/logger';

/** A scheduler that can be stopped cleanly during process shutdown. */
export interface SchedulerHandle {
  /**
   * Prevent future ticks and wait for the currently running tick (if any). Safe to call more than
   * once. It never rejects: a tick failure is logged, not propagated into the shutdown path.
   */
  stop(): Promise<void>;
}

export interface IntervalSchedulerOptions {
  name: string;
  intervalMs: number;
  tick: () => Promise<void>;
  runImmediately?: boolean;
}

/**
 * One interval loop with the shutdown behaviour every in-process scheduler needs:
 *
 * - a tick never overlaps the previous one;
 * - `stop()` clears the timer and awaits the in-flight tick;
 * - a rejected tick is logged instead of becoming an unhandled rejection.
 */
export function startIntervalScheduler(options: IntervalSchedulerOptions): SchedulerHandle {
  let stopped = false;
  let current: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;

  const run = (): void => {
    if (stopped || current) return;
    current = Promise.resolve()
      .then(options.tick)
      .catch((err) => {
        logger.error(
          { scheduler: options.name, err: (err as Error).message },
          'scheduler tick failed',
        );
      })
      .finally(() => {
        current = undefined;
      });
  };

  if (options.runImmediately) run();
  timer = setInterval(run, options.intervalMs);

  return {
    async stop(): Promise<void> {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = undefined;
      if (current) await current;
    },
  };
}
