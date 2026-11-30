import { env } from '../config/env';
import { logger } from '../lib/logger';
import { inc } from '../lib/metrics';
import { listAllCampaigns, listCampaigns } from '../domain/campaignStore';
import { queueLength } from '../domain/campaignStore';
import { getSenderGauge, getSenderProfile } from '../domain/senderStore';
import { finalizeIfDone, redistributeStranded, sendFromSender, startCampaign, endCampaign, markBatchRound } from '../domain/campaignDispatch';
import { campaignTickAction } from '../domain/campaignLifecycle';
import { eventStartEpoch } from '../domain/invite';
import { campaignVariants } from '../domain/campaignVariants';
import { saveCampaign } from '../domain/campaignStore';
import {
  allocateBatch,
  dueForNextBatch,
  jitterDelay,
  orderClaims,
  senderBatchDue,
  senderReadiness,
  type SenderClaim,
} from '../domain/campaignSchedule';
import { runInWorkspace } from '../domain/workspaceContext';
import { DEFAULT_WORKSPACE_ID } from '../domain/workspace';
import type { SchedulerHandle } from './handle';

export interface MailboxTickResult {
  connectionId: string;
  sent: number;
  failed: number;
  campaigns: string[];
  /** Per-campaign successes, used to close a batched round only when something actually went out. */
  sentByCampaign?: Record<string, number>;
  reason?: string;
}

export interface TickResult {
  mailboxes: number;
  sent: number;
  failed: number;
  redistributed: number;
  campaigns: string[];
}

async function activeCampaigns() {
  return (await listCampaigns()).filter((c) => c.status === 'active');
}

/**
 * Serve one mailbox: fold its claims across every active campaign into a single
 * priority-ordered budget, then send one batch per campaign slice. This is where
 * multi-campaign arbitration happens — a mailbox is a shared, rate-limited resource.
 */
async function runMailbox(
  connectionId: string,
  now: Date,
  ignoreDelay: boolean,
  shouldStop?: () => boolean,
): Promise<MailboxTickResult> {
  const base: MailboxTickResult = { connectionId, sent: 0, failed: 0, campaigns: [], sentByCampaign: {} };
  if (shouldStop?.()) return { ...base, reason: 'shutdown' };
  const active = await activeCampaigns();

  const claims: SenderClaim[] = [];
  for (const camp of active) {
    const ps = camp.senders.find((s) => s.connectionId === connectionId);
    if (!ps || !ps.enabled) continue;
    if (!senderBatchDue(camp, ps, now.getTime())) continue;
    const queued = await queueLength(camp.id, connectionId);
    if (queued > 0) claims.push({ campaignId: camp.id, campaignPriority: ps.priority ?? 5, createdAt: camp.createdAt, queued });
  }
  if (!claims.length) return { ...base, reason: 'nothing queued for this mailbox' };

  const profile = await getSenderProfile(connectionId);
  const gauge = await getSenderGauge(connectionId, now);

  const readiness = senderReadiness({
    enabled: profile.enabled,
    inWindow: gauge.inWindow,
    coolingUntil: gauge.state.cooldownUntil,
    now: now.getTime(),
    capToday: gauge.capToday,
    sentToday: gauge.sentToday,
  });
  if (!readiness.ready) return { ...base, reason: readiness.reason };

  if (!ignoreDelay && !dueForNextBatch(gauge.state.lastSentAt, profile.minDelayMs, now.getTime())) {
    return { ...base, reason: 'inter-batch delay' };
  }

  const ordered = orderClaims(claims);
  // One blast per account: the daily headroom is the budget. A batched campaign still caps each
  // round at its own `eventBatchSize`; a normal campaign uses the whole allowance in one pass.
  const budget = allocateBatch(readiness.allowance, ordered);
  const campaigns: string[] = [];
  const sentByCampaign: Record<string, number> = {};
  let sent = 0;
  let failed = 0;

  for (const claim of ordered) {
    if (shouldStop?.()) break;

    const camp = active.find((c) => c.id === claim.campaignId);
    const ps = camp && camp.senders.find((s) => s.connectionId === connectionId);
    if (!camp || !ps) continue;

    const perVariantSize =
      camp.batchSizeMode === 'per_variant' && camp.eventBatchSize
        ? camp.eventBatchSize * Math.max(1, campaignVariants(camp).length)
        : camp.eventBatchSize;
    const cap = perVariantSize && perVariantSize > 0 ? perVariantSize : Number.MAX_SAFE_INTEGER;
    const take = Math.min(budget[claim.campaignId] ?? 0, cap);
    if (take <= 0) continue;

    const res = await sendFromSender(camp, ps, take, { ignoreDelay: true });
    sent += res.sent;
    failed += res.failed;
    if (res.sent) sentByCampaign[camp.id] = (sentByCampaign[camp.id] ?? 0) + res.sent;
    if (res.sent || res.failed) campaigns.push(camp.id);
    if (res.sent > 0) await markBatchRound(camp.id, connectionId, now.getTime());
  }

  return {
    connectionId,
    sent,
    failed,
    campaigns,
    sentByCampaign,
    reason: sent || failed ? undefined : 'no capacity',
  };
}

/**
 * Activate campaigns whose scheduled start has arrived, and end any past their deadline.
 *
 * Runs before the send pass so it only ever sees campaigns that should genuinely be sending. A
 * scheduled campaign whose audience turns out to be empty is paused with `lastError` rather than
 * being retried silently on every tick.
 */
async function applyLifecycleCampaign(camp: Awaited<ReturnType<typeof listCampaigns>>[number], now: Date): Promise<void> {
  // A batched campaign cannot usefully invite people after its event has begun.
  if (camp.eventBatchSize && (camp.status === 'active' || camp.status === 'scheduled')) {
    const start = eventStartEpoch(camp.event.start, camp.event.timeZone);
    if (start !== null && now.getTime() >= start) {
      await endCampaign(camp.id, 'Stopped at the event start');
      logger.info({ campaignId: camp.id }, 'campaign ended at its event start');
      return;
    }
  }

  const action = campaignTickAction(camp, now.getTime());

  if (action === 'activate') {
    try {
      await startCampaign(camp.id);
      logger.info({ campaignId: camp.id }, 'scheduled campaign activated');
    } catch (err) {
      const msg = (err as Error).message;
      camp.status = 'paused';
      camp.lastError = `Could not start on schedule: ${msg}`;
      await saveCampaign(camp);
      logger.warn({ campaignId: camp.id, err: msg }, 'scheduled campaign could not start; paused for review');
    }
    return;
  }

  if (action === 'end') {
    await endCampaign(camp.id, 'Stopped at the send-by time');
    logger.info({ campaignId: camp.id }, 'campaign ended at its send-by time');
  }
}

async function applyLifecycle(now: Date): Promise<void> {
  const camps = await listAllCampaigns();
  for (const camp of camps) {
    const workspaceId = camp.workspaceId || DEFAULT_WORKSPACE_ID;
    await runInWorkspace({ workspaceId, role: 'owner' }, () => applyLifecycleCampaign(camp, now));
  }
}

/** One full pass over every mailbox that has campaign work queued. */
export async function runCampaignTick(
  options: { now?: Date; shouldStop?: () => boolean } = {},
): Promise<TickResult> {
  const now = options.now ?? new Date();
  const empty: TickResult = { mailboxes: 0, sent: 0, failed: 0, redistributed: 0, campaigns: [] };

  if (options.shouldStop?.()) return empty;

  // Lifecycle first, so the send pass only sees campaigns that should actually be sending.
  await applyLifecycle(now);
  if (options.shouldStop?.()) return empty;

  const active = (await listAllCampaigns()).filter((campaign) => campaign.status === 'active');
  if (!active.length) return empty;

  const mailboxes = new Set<string>();
  for (const camp of active) {
    for (const s of camp.senders) {
      if (!s.enabled) continue;
      if ((await queueLength(camp.id, s.connectionId)) > 0) mailboxes.add(s.connectionId);
    }
  }

  let sent = 0;
  let failed = 0;
  let worked = 0;
  const campaigns = new Set<string>();
  const sentByCampaign: Record<string, number> = {};

  for (const connectionId of mailboxes) {
    if (options.shouldStop?.()) break;
    try {
      const mailboxCampaign = active.find((camp) =>
        camp.senders.some((sender) => sender.connectionId === connectionId && sender.enabled));
      const workspaceId = mailboxCampaign?.workspaceId || DEFAULT_WORKSPACE_ID;
      const res = await runInWorkspace({ workspaceId, role: 'owner' }, () =>
        runMailbox(connectionId, now, false, options.shouldStop));
      sent += res.sent;
      failed += res.failed;
      if (res.sentByCampaign) {
        for (const [id, count] of Object.entries(res.sentByCampaign)) {
          sentByCampaign[id] = (sentByCampaign[id] ?? 0) + count;
        }
      }
      if (res.sent || res.failed) {
        worked += 1;
        res.campaigns.forEach((id) => campaigns.add(id));
      } else if (res.reason && res.reason !== 'nothing queued for this mailbox') {
        logger.debug({ connectionId, reason: res.reason }, 'campaign tick skipped mailbox');
      }
    } catch (err) {
      logger.error({ connectionId, err: (err as Error).message }, 'campaign tick failed for mailbox');
    }
  }

  let redistributed = 0;
  for (const camp of active) {
    if (options.shouldStop?.()) break;
    try {
      const workspaceId = camp.workspaceId || DEFAULT_WORKSPACE_ID;
      redistributed += await runInWorkspace({ workspaceId, role: 'owner' }, () => redistributeStranded(camp));
    } catch (err) {
      logger.error({ campaignId: camp.id, err: (err as Error).message }, 'redistribution failed');
    }
  }

  for (const camp of active) {
    if (options.shouldStop?.()) break;
    try {
      const workspaceId = camp.workspaceId || DEFAULT_WORKSPACE_ID;
      await runInWorkspace({ workspaceId, role: 'owner' }, () => finalizeIfDone(camp.id));
    } catch (err) {
      logger.error({ campaignId: camp.id, err: (err as Error).message }, 'campaign finalize failed');
    }
  }

  inc('campaign_ticks_total');
  if (sent || failed || redistributed) {
    logger.info({ sent, failed, redistributed, mailboxes: worked, campaigns: [...campaigns] }, 'campaign tick complete');
  }

  return { mailboxes: worked, sent, failed, redistributed, campaigns: [...campaigns] };
}

/** Operator-pressed "send now" for a single mailbox (daily cap still applies, pacing does not). */
export async function runSenderNow(connectionId: string): Promise<MailboxTickResult> {
  return runMailbox(connectionId, new Date(), true);
}

/**
 * Self-rescheduling loop with jittered spacing so a fleet of mailboxes never fires in
 * lockstep. A tick is never started while the previous one is still running.
 */
export function startCampaignScheduler(): SchedulerHandle {
  const base = Math.max(1000, env.CAMPAIGN_TICK_INTERVAL_MS);
  const gap = (): number => base + jitterDelay(Math.floor(base * 0.1));
  let stopped = false;
  let current: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;

  const run = (): void => {
    if (stopped || current) return;
    current = runCampaignTick({ shouldStop: () => stopped })
      .then(
        () => undefined,
        (err) => logger.error({ err: (err as Error).message }, 'campaign scheduler tick failed'),
      )
      .finally(() => {
        current = undefined;
        if (!stopped) timer = setTimeout(run, gap());
      });
  };

  timer = setTimeout(run, gap());
  return {
    async stop(): Promise<void> {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
      if (current) await current;
    },
  };
}
