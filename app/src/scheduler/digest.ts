import { runDigestTick } from '../domain/weeklyDigestRun';
import { startIntervalScheduler, type SchedulerHandle } from './handle';

/** Checks every 15 minutes whether any workspace's weekly results email is due. */
export function startDigestScheduler(): SchedulerHandle {
  return startIntervalScheduler({
    name: 'weekly-digest',
    intervalMs: 15 * 60 * 1000,
    tick: async () => {
      await runDigestTick();
    },
  });
}
