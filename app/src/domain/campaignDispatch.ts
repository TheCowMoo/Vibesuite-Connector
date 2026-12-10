import { env } from '../config/env';
import { logger } from '../lib/logger';
import { inc } from '../lib/metrics';
import { createInviteEvent } from '../google/events';
import { getConnection, saveConnection } from './connectionStore';
import { getList } from './listStore';
import { eventStartEpoch } from './invite';
import { planEventGroups } from './inviteEventPlan';
import { sleep, withRetry } from '../lib/backoff';
import { buildAudience, describeEmptyAudience } from './audience';
import { getInvitedEmails, markInvited } from './inviteStore';
import { getSession } from './sessionStore';
import {
  bumpSenderDay,
  bumpSenderHour,
  getSenderGauge,
  getSenderProfile,
  getSenderState,
  isoHour,
  saveSenderState,
} from './senderStore';
import { isoDate } from './senderLoad';
import {
  bumpCampaignSender,
  clearCampaignQueues,
  clearCampaignVariantMap,
  clearRecipients,
  getCampaign,
  getCampaignVariantMap,
  listAllCampaigns,
  markCampaignEvent,
  markCampaignTestEvent,
  popQueue,
  pushQueue,
  queueLength,
  releaseRecipient,
  requeueFront,
  resetCampaignCounters,
  saveCampaign,
  saveRecipient,
  setCampaignVariantMap,
  setRecipients,
  tryClaimRecipient,
} from './campaignStore';
import { allocateEmails, type Campaign, type CampaignSender, type RecipientRecord } from './campaign';
import { assignVariants, campaignVariants, capVariantGroups, groupEmailsByVariant } from './campaignVariants';
import { startBlockedByDeadline } from './campaignLifecycle';
import {
  blockedSendReasons,
  dueForNextBatch,
  senderBatchAt,
  senderBatchDue,
  senderCanProgress,
  senderReadiness,
} from './campaignSchedule';
import { describeSendError, isGoogleAuthExpired } from './campaignSendError';
import { variantJoinUrl } from './joinLink';
import { bumpWorkspaceUsage, getWorkspace, getWorkspaceUsage } from './workspaceStore';
import { applyVerificationPolicy, type VerificationSummary } from './emailVerificationPolicy';
import { loadListVerificationResults, snapshotCampaignVerification } from './emailVerificationLookup';
import { clearCampaignVerification } from './listVerificationStore';

/** The linked call, if this campaign has one. Each variant's link is resolved separately. */
async function campaignSession(camp: Campaign) {
  if (!camp.sessionId) return null;
  return getSession(camp.sessionId);
}

/** Freeze the audience, drop anyone already invited for that list, partition across senders. */
export async function startCampaign(
  id: string,
): Promise<{
  recipients: number;
  perSender: Record<string, number>;
  alreadyInvited: number;
  invalid: number;
  reInviting: number;
  excludedByVerification: number;
  verification: VerificationSummary;
  verificationWarnings: string[];
}> {
  const camp = await getCampaign(id);
  if (!camp) throw new Error('campaign not found');
  if (camp.workspaceId) {
    const workspace = await getWorkspace(camp.workspaceId);
    if (!workspace) throw new Error('workspace not found');
    const active = (await listAllCampaigns()).filter(
      (other) => other.workspaceId === camp.workspaceId && other.status === 'active' && other.id !== camp.id,
    );
    if (active.length >= workspace.plan.limits.maxActiveCampaigns) {
      throw new Error(
        `This workspace can run ${workspace.plan.limits.maxActiveCampaigns} active campaigns on the ${workspace.plan.tier} plan.`,
      );
    }
  }

  // Freezing an audience for a campaign that is already out of time would queue work the next tick
  // immediately throws away; refusing up front tells the operator what to fix instead.
  const blocked = startBlockedByDeadline(camp, Date.now());
  if (blocked) throw new Error(blocked);

  const list = await getList(camp.listId);
  if (!list || !list.result) throw new Error('list has no segmentation result — run Segment first');

  // The same helper the invite composer previews with, so what the operator was shown before
  // pressing Begin sending is exactly what gets frozen here.
  // `includeAlreadyInvited` lets an operator deliberately re-invite a list. The repeat count is
  // taken against the unfiltered set, so the caller can report how many are re-invitations.
  const allInvited = await getInvitedEmails(camp.listId);
  const audience = buildAudience(
    list.result,
    camp.segments,
    camp.includeAlreadyInvited ? new Set<string>() : allInvited,
  );
  const audienceEmails = audience.emails;
  if (!audienceEmails.length) throw new Error(describeEmptyAudience(audience));

  // Pre-send verification is warning-only. Undeliverable and do-not-send addresses are removed when
  // GHL has a result for them; catch-all, unknown and unchecked addresses still go out with a warning.
  const verificationResults = await loadListVerificationResults(camp.listId, audienceEmails);
  const verification = applyVerificationPolicy(audienceEmails, verificationResults);
  const emails = verification.allowed;
  if (!emails.length) {
    const why = verification.warnings.length ? ` ${verification.warnings.join(' ')}` : '';
    throw new Error(`every address was excluded by email verification.${why}`);
  }
  const reInviting = camp.includeAlreadyInvited ? emails.filter((e) => allInvited.has(e)).length : 0;

  const connectionIds = camp.senders.map((s) => s.connectionId);
  await clearCampaignQueues(id, connectionIds);
  await resetCampaignCounters(id, connectionIds);
  await clearRecipients(id);
  await clearCampaignVariantMap(id);
  await clearCampaignVerification(id);
  await snapshotCampaignVerification(id, camp.listId, audienceEmails);

  // Freeze the copy-variant split with the audience. The queue still carries plain emails; this map is
  // what lets a mailbox group its claimed slice by variant without an extra read per recipient.
  const variants = campaignVariants(camp);
  const variantByEmail = assignVariants(emails, variants);
  await setCampaignVariantMap(id, variantByEmail);

  const allocated = allocateEmails(emails, camp.senders);
  const records: RecipientRecord[] = [];
  const perSender: Record<string, number> = {};

  for (const connectionId of Object.keys(allocated)) {
    const list_ = allocated[connectionId];
    perSender[connectionId] = list_.length;
    for (const email of list_) {
      records.push({
        email,
        connectionId,
        status: 'pending',
        variant: variantByEmail[email.trim().toLowerCase()] ?? variants[0].id,
      });
    }
    await pushQueue(id, connectionId, list_);
  }

  await setRecipients(id, records);
  camp.status = 'active';
  camp.startedAt = Date.now();
  camp.completedAt = undefined;
  // A fresh run starts with no account between rounds. The campaign-level field is the legacy gate;
  // per-account timers take over as each mailbox completes its first round.
  camp.senders = camp.senders.map((sender) => ({
    ...sender,
    lastBatchAt: undefined,
    nextBatchAt: undefined,
  }));
  camp.lastBatchAt = undefined;
  camp.nextBatchAt = undefined;
  // The start time has been consumed — whether the scheduler fired it or an operator pressed
  // "Begin now" early — so it must not linger and describe a start that already happened.
  camp.scheduledStartAt = undefined;
  await saveCampaign(camp);

  return {
    recipients: records.length,
    perSender,
    alreadyInvited: audience.alreadyInvited.length,
    invalid: audience.invalid.length,
    reInviting,
    excludedByVerification: verification.excluded.doNotSend.length + verification.excluded.undeliverable.length,
    verification: verification.summary,
    verificationWarnings: verification.warnings,
  };
}

export interface SenderBatchResult {
  connectionId: string;
  sent: number;
  failed: number;
  remaining: number;
  skipped: boolean;
  reason?: string;
  /** Set when the account is between batched rounds. */
  nextBatchAt?: number;
}

export interface BatchBlock {
  connectionId?: string;
  reason: string;
}

export interface BatchResult {
  sent: number;
  failed: number;
  perSender: SenderBatchResult[];
  completed: boolean;
  /** Per-sender reasons when the batch could not send anything. */
  blocked: BatchBlock[];
}

export interface SendOptions {
  /** Operators pressing "send now" skip the inter-batch pacing delay. */
  ignoreDelay?: boolean;
}

/**
 * Every automatic batch and manual send draws from the workspace's monthly invitation allowance.
 * The scheduler runs outside a request context, so this uses the campaign's own workspace id.
 */
async function workspaceInvitationHeadroom(camp: Campaign): Promise<number> {
  if (!camp.workspaceId) return Number.MAX_SAFE_INTEGER;
  const workspace = await getWorkspace(camp.workspaceId);
  if (!workspace) return 0;
  const usage = await getWorkspaceUsage(camp.workspaceId);
  return Math.max(0, workspace.plan.limits.monthlyInvitations - usage.invitationsSent);
}

/**
 * Send at most the mailbox's daily blast for one campaign, honouring that
 * mailbox's daily cap, ramp, send window and cooldown.
 */
export async function sendFromSender(
  camp: Campaign,
  ps: CampaignSender,
  maxCount: number,
  opts: SendOptions = {},
): Promise<SenderBatchResult> {
  const campaignId = camp.id;
  const queued = await queueLength(campaignId, ps.connectionId);
  const conn = await getConnection(ps.connectionId);
  if (!conn) {
    return { connectionId: ps.connectionId, sent: 0, failed: 0, remaining: queued, skipped: true, reason: 'connection missing' };
  }
  if (conn.status !== 'active') {
    return { connectionId: ps.connectionId, sent: 0, failed: 0, remaining: queued, skipped: true, reason: 'Google account is not connected' };
  }

  const profile = await getSenderProfile(ps.connectionId);
  const gauge = await getSenderGauge(ps.connectionId);

  const readiness = senderReadiness({
    enabled: profile.enabled,
    inWindow: gauge.inWindow,
    coolingUntil: gauge.state.cooldownUntil,
    now: Date.now(),
    capToday: gauge.capToday,
    sentToday: gauge.sentToday,
  });
  if (!readiness.ready) {
    return { connectionId: ps.connectionId, sent: 0, failed: 0, remaining: queued, skipped: true, reason: readiness.reason };
  }
  if (!opts.ignoreDelay && !dueForNextBatch(gauge.state.lastSentAt, profile.minDelayMs, Date.now())) {
    return { connectionId: ps.connectionId, sent: 0, failed: 0, remaining: queued, skipped: true, reason: 'inter-batch delay' };
  }

  const variants = campaignVariants(camp);
  const fallbackVariant = variants[0].id;
  const activeVariants = new Set(variants.map((v) => v.id));
  const perVariantLimit =
    camp.batchSizeMode === 'per_variant' && camp.eventBatchSize && camp.eventBatchSize > 0
      ? camp.eventBatchSize
      : undefined;
  // In per-variant mode each active variant gets its own event of `eventBatchSize`; the account's
  // claim must be large enough for all of them, bounded by the mailbox's daily headroom and the
  // campaign's share of a shared mailbox.
  const batchCap = perVariantLimit
    ? perVariantLimit * Math.max(1, variants.length)
    : camp.eventBatchSize && camp.eventBatchSize > 0
      ? camp.eventBatchSize
      : maxCount;
  const allowance = Math.min(readiness.allowance, maxCount, batchCap, queued, await workspaceInvitationHeadroom(camp));
  if (allowance <= 0) {
    return { connectionId: ps.connectionId, sent: 0, failed: 0, remaining: queued, skipped: true, reason: 'nothing queued or workspace invitation limit reached' };
  }

  const session = await campaignSession(camp);
  const now = new Date();
  const todayISO = isoDate(now);
  const hourISO = isoHour(now);

  {
    const popped = await popQueue(campaignId, ps.connectionId, allowance);
    const variantByEmail = await getCampaignVariantMap(campaignId, popped);

    // In per-variant mode, cap each variant at the configured event size before claiming. The excess
    // goes back to the queue, so a two-variant campaign sends 300 + 300 rather than silently 150 + 150.
    let candidates = popped;
    if (perVariantLimit) {
      const capped = capVariantGroups(
        groupEmailsByVariant(popped, variantByEmail, fallbackVariant, variants),
        perVariantLimit,
      );
      if (capped.excess.length) await requeueFront(campaignId, ps.connectionId, capped.excess);
      candidates = Array.from(capped.selected.values()).flat();
    }

    // Claim first — a recipient is only ever invited once per campaign.
    const claimed: string[] = [];
    for (const email of candidates) {
      const raw = variantByEmail[email.trim().toLowerCase()];
      const variant = (raw && activeVariants.has(raw as typeof fallbackVariant) ? raw : fallbackVariant) as typeof fallbackVariant;
      if (await tryClaimRecipient(campaignId, email)) claimed.push(email);
      else await saveRecipient(campaignId, { email, connectionId: ps.connectionId, status: 'sent', sentAt: Date.now(), variant });
    }

    // Each variant gets its own event(s): Google Calendar has one summary/description per event.
    // `per_account` splits the round across variants; `per_variant` already capped each group.
    const grouped = groupEmailsByVariant(claimed, variantByEmail, fallbackVariant, variants);
    let sent = 0;
    let failed = 0;
    let lastFailure: string | undefined;
    const failedEmails: string[] = [];

    for (const variant of variants) {
      const group = grouped.get(variant.id) ?? [];
      if (!group.length) continue;

      const parts = planEventGroups(group, { maxAttendees: env.MAX_EVENT_ATTENDEES });

      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (!part.length) continue;
        const summary = parts.length > 1 ? `${variant.summary} (${i + 1}/${parts.length})` : variant.summary;
        const location = variantJoinUrl(variant, session ?? undefined, camp.event.location);
        try {
          const res = await withRetry(
            () =>
              createInviteEvent(conn, {
                summary,
                description: variant.description ?? camp.event.description,
                location,
                start: camp.event.start,
                end: camp.event.end,
                timeZone: camp.event.timeZone,
                emails: part,
              }),
            { retries: 3 },
          );

          sent += part.length;
          // Lets RSVP webhooks say which campaign (and variant) the reply belongs to.
          await markCampaignEvent(ps.connectionId, res.id, campaignId, variant.id).catch((err) => {
            logger.warn({ campaignId, eventId: res.id, err: (err as Error).message }, 'could not link event to campaign');
          });
          for (const email of part) {
            await saveRecipient(campaignId, {
              email,
              connectionId: ps.connectionId,
              status: 'sent',
              sentAt: Date.now(),
              eventId: res.id,
              variant: variant.id,
            });
          }
          await markInvited(camp.listId, part, {
            summary: variant.summary,
            start: camp.event.start,
            source: 'campaign',
          });
          await bumpSenderDay(ps.connectionId, todayISO, 'sent', part.length);
          await bumpSenderHour(ps.connectionId, hourISO, part.length);
          await bumpCampaignSender(campaignId, ps.connectionId, 'sent', part.length);
          inc('campaign_invites_sent_total');
        } catch (err) {
          const msg = describeSendError(err, conn.googleAuthType);
          lastFailure = msg;
          if (isGoogleAuthExpired(msg) && conn.googleAuthType !== 'service_account' && conn.status !== 'disconnected') {
            // The refresh token is dead, not the campaign. Mark the connection so the panel offers
            // a reconnect instead of silently retrying a token Google will keep rejecting.
            conn.status = 'disconnected';
            conn.updatedAt = Date.now();
            try {
              await saveConnection(conn);
            } catch (saveErr) {
              logger.error({ connectionId: ps.connectionId, err: (saveErr as Error).message }, 'could not mark Google connection disconnected');
            }
          }
          failed += part.length;
          failedEmails.push(...part);
          for (const email of part) {
            await saveRecipient(campaignId, {
              email,
              connectionId: ps.connectionId,
              status: 'failed',
              error: msg,
              variant: variant.id,
            });
            await releaseRecipient(campaignId, email);
          }
          await bumpSenderDay(ps.connectionId, todayISO, 'failed', part.length);
          await bumpCampaignSender(campaignId, ps.connectionId, 'failed', part.length);
          inc('campaign_invites_failed_total');
          logger.error({ campaignId, connectionId: ps.connectionId, variant: variant.id, err: msg }, 'campaign invite batch failed');
        }
        if (i < parts.length - 1) await sleep(env.INVITE_DELAY_MS);
      }
      // Unlimited variants can mean many events in one pass; a small gap keeps Google happy.
      if (variants.indexOf(variant) < variants.length - 1) await sleep(env.INVITE_DELAY_MS);
    }

    // Sender health: cooldown on repeated failures, clear on success.
    const state = await getSenderState(ps.connectionId);
    if (failed > 0) {
      state.errorStreak = (state.errorStreak ?? 0) + 1;
      state.lastError = lastFailure ?? 'invite batch failed';
      if (state.errorStreak >= env.CAMPAIGN_COOLDOWN_ON_ERRORS) {
        state.cooldownUntil = Date.now() + env.CAMPAIGN_COOLDOWN_HOURS * 3600000;
        logger.warn({ connectionId: ps.connectionId, hours: env.CAMPAIGN_COOLDOWN_HOURS }, 'sender cooled down after repeated errors');
      }
      await requeueFront(campaignId, ps.connectionId, failedEmails);
    } else if (sent > 0) {
      state.errorStreak = 0;
      state.lastError = undefined;
      state.lastSentAt = Date.now();
    }
    await saveSenderState(ps.connectionId, state);
    if (sent > 0 && camp.workspaceId) {
      await bumpWorkspaceUsage(camp.workspaceId, 'invitationsSent', sent);
    }

    return {
      connectionId: ps.connectionId,
      sent,
      failed,
      remaining: await queueLength(campaignId, ps.connectionId),
      skipped: false,
    };
  }
}

/** Flip a campaign to `completed` once every mailbox queue is empty. */
export async function finalizeIfDone(campaignId: string): Promise<boolean> {
  const camp = await getCampaign(campaignId);
  if (!camp) return false;

  const outstanding = (await Promise.all(camp.senders.map((s) => queueLength(campaignId, s.connectionId)))).reduce((a, b) => a + b, 0);
  if (outstanding > 0) return false;

  if (camp.status === 'active') {
    camp.status = 'completed';
    camp.completedAt = Date.now();
    await saveCampaign(camp);
  }
  return true;
}

/**
 * Move queued work off mailboxes that cannot make progress (paused or cooling) onto
 * mailboxes that can, so one bad mailbox never strands a campaign. Cooldowns are
 * temporary, but the work still moves — the cooled mailbox refills on its own.
 */
/**
 * Stop a campaign for good.
 *
 * Queues are intentionally left intact: the detail view still reports what never went out, and
 * `counts.pending` stays truthful. Nothing already sent is recalled — people who were invited keep
 * their calendar invitations.
 */
export async function endCampaign(id: string, reason?: string): Promise<Campaign | null> {
  const camp = await getCampaign(id);
  if (!camp) return null;
  if (camp.status === 'ended' || camp.status === 'completed') return camp;

  camp.status = 'ended';
  camp.completedAt = Date.now();
  camp.scheduledStartAt = undefined;
  if (reason) camp.lastError = reason;
  await saveCampaign(camp);
  return camp;
}

export async function redistributeStranded(camp: Campaign): Promise<number> {
  const [connections, profiles, gauges] = await Promise.all([
    Promise.all(camp.senders.map((s) => getConnection(s.connectionId))),
    Promise.all(camp.senders.map((s) => getSenderProfile(s.connectionId))),
    Promise.all(camp.senders.map((s) => getSenderGauge(s.connectionId))),
  ]);
  const healthy: CampaignSender[] = [];
  const stranded: string[] = [];

  camp.senders.forEach((s, i) => {
    // The campaign row switch and the Sending accounts profile switch are separate. A paused
    // profile must count as stranded, otherwise its queue can sit there forever while the
    // scheduler considers the mailbox healthy.
    if (senderCanProgress({
      enabled: s.enabled,
      profileEnabled: profiles[i].enabled,
      connected: connections[i]?.status === 'active',
      cooling: gauges[i].cooling,
    })) {
      healthy.push(s);
    } else {
      stranded.push(s.connectionId);
    }
  });
  if (!healthy.length || !stranded.length) return 0;

  const activeVariants = campaignVariants(camp);
  const activeIds = new Set(activeVariants.map((v) => v.id));
  const fallbackVariant = activeVariants[0].id;
  let moved = 0;

  for (const from of stranded) {
    const queued = await queueLength(camp.id, from);
    if (queued <= 0) continue;

    const emails = await popQueue(camp.id, from, queued);
    if (!emails.length) continue;
    const variantByEmail = await getCampaignVariantMap(camp.id, emails);

    const targets = healthy.filter((h) => h.connectionId !== from);
    if (!targets.length) {
      await requeueFront(camp.id, from, emails);
      continue;
    }

    const allocated = allocateEmails(
      emails,
      targets.map((t) => ({ connectionId: t.connectionId, enabled: true, priority: t.priority })),
    );

    for (const target of Object.keys(allocated)) {
      const slice = allocated[target];
      if (!slice.length) continue;
      await pushQueue(camp.id, target, slice);
      for (const email of slice) {
        const raw = variantByEmail[email.trim().toLowerCase()];
        await saveRecipient(camp.id, {
          email,
          connectionId: target,
          status: 'pending',
          variant: (raw && activeIds.has(raw as typeof fallbackVariant) ? raw : fallbackVariant) as typeof fallbackVariant,
        });
      }
      moved += slice.length;
    }

    logger.info({ campaignId: camp.id, from, moved: emails.length }, 'redistributed stranded invites');
  }

  if (moved > 0) inc('campaign_invites_redistributed_total', {}, moved);
  return moved;
}

/**
 * Send a batch from every enabled mailbox of a campaign — the manual "send batch"
 * action. The scheduler calls `sendFromSender` directly so it can arbitrate between
 * campaigns that share a mailbox.
 */
export async function sendCampaignBatch(campaignId: string): Promise<BatchResult> {
  const camp = await getCampaign(campaignId);
  if (!camp) throw new Error('campaign not found');
  // Paused campaigns can still run a manual batch; their queues are untouched and the campaign stays
  // paused afterwards. Only terminal states and drafts are refused.
  if (camp.status !== 'active' && camp.status !== 'paused') throw new Error('campaign is not active');

  // A manual batch must respect the stop time too, otherwise it can slip invitations out between the
  // deadline passing and the next scheduler tick ending the campaign.
  const deadlineError = startBlockedByDeadline(camp, Date.now());
  if (deadlineError) throw new Error(deadlineError);

  if (camp.eventBatchSize) {
    const eventStart = eventStartEpoch(camp.event.start, camp.event.timeZone);
    if (eventStart !== null && Date.now() >= eventStart) {
      throw new Error('the event has already started — an invitation would arrive too late');
    }
  }

  // Move work off paused, cooling or campaign-disabled mailboxes before a manual pass. Without
  // this, "Send next batch now" can return 0 while the only queued work sits on an unusable sender.
  await redistributeStranded(camp);

  const perSender: SenderBatchResult[] = [];
  let sent = 0;
  let failed = 0;
  const now = Date.now();
  // `sendFromSender` caps this at the account's daily headroom; a batched campaign also caps it at
  // `eventBatchSize` (or `eventBatchSize × variants` in per-variant mode). Passing a huge number here
  // means "use the allowance", not "send everything".
  const limit = Number.MAX_SAFE_INTEGER;

  for (const ps of camp.senders) {
    if (!ps.enabled) {
      const remaining = await queueLength(campaignId, ps.connectionId);
      if (remaining > 0) {
        perSender.push({
          connectionId: ps.connectionId,
          sent: 0,
          failed: 0,
          remaining,
          skipped: true,
          reason: 'campaign sender disabled',
        });
      }
      continue;
    }
    if (!senderBatchDue(camp, ps, now)) {
      const remaining = await queueLength(campaignId, ps.connectionId);
      const at = senderBatchAt(camp, ps);
      perSender.push({
        connectionId: ps.connectionId,
        sent: 0,
        failed: 0,
        remaining,
        skipped: true,
        reason: at ? `next round opens at ${new Date(at).toISOString()}` : 'waiting for the next round',
        nextBatchAt: at,
      });
      continue;
    }
    const res = await sendFromSender(camp, ps, limit, { ignoreDelay: true });
    perSender.push(res);
    sent += res.sent;
    failed += res.failed;
    if (res.sent > 0) await markBatchRound(campaignId, ps.connectionId, now);
  }

  const completed = await finalizeIfDone(campaignId);
  let blocked: BatchBlock[] = [];
  if (!camp.senders.some((sender) => sender.enabled)) {
    blocked = [{ reason: 'no enabled sending accounts' }];
  } else if (sent === 0 && failed === 0) {
    blocked = blockedSendReasons(perSender);
    if (!blocked.length) blocked = [{ reason: 'no invitations were sent' }];
  }

  return { sent, failed, perSender, completed, blocked };
}

/**
 * Close one mailbox's batched round: that sender's next pass waits for the delay.
 *
 * Per-account timers are deliberate. One mailbox sending its round must not delay another mailbox,
 * and a blocked mailbox must not consume its day just because a sibling sent.
 */
export async function markBatchRound(campaignId: string, connectionId: string, now = Date.now()): Promise<void> {
  const camp = await getCampaign(campaignId);
  if (!camp || !camp.eventBatchSize) return;
  const sender = camp.senders.find((s) => s.connectionId === connectionId);
  if (!sender) return;
  sender.lastBatchAt = now;
  const delay = camp.batchDelayMinutes ?? 0;
  sender.nextBatchAt = delay > 0 ? now + delay * 60_000 : now;
  await saveCampaign(camp);
}

export interface TestCopyResult {
  eventId: string;
  htmlLink?: string;
  variantId: string;
  sentTo: string[];
}

/**
 * Send a real calendar invite with one variant's copy to test addresses.
 *
 * This deliberately does not touch recipients, queues, caps, stats or `list:{id}:invited`: it is a
 * preview of the actual invitation, not a send. The event ID is remembered so the RSVP pipeline
 * ignores responses to it.
 */
export async function sendCampaignTestCopy(
  camp: Campaign,
  input: { emails: string[]; variantId?: string; connectionId?: string },
): Promise<TestCopyResult> {
  const variants = campaignVariants(camp);
  const variant = input.variantId
    ? variants.find((v) => v.id === input.variantId)
    : variants[0];
  if (!variant) throw new Error(`copy variant ${input.variantId} not found`);

  const sender = camp.senders.find(
    (s) => s.enabled && (!input.connectionId || s.connectionId === input.connectionId),
  );
  if (!sender) throw new Error('choose an enabled sending account from this campaign');

  const conn = await getConnection(sender.connectionId);
  if (!conn) throw new Error('sending account not found');
  if (conn.status !== 'active') throw new Error('sending account is not connected to Google');

  const emails = Array.from(
    new Set(
      (input.emails || [])
        .map((email) => String(email).trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  if (!emails.length) throw new Error('add at least one test email address');
  if (emails.length > 5) throw new Error('a test copy can go to at most 5 addresses');
  const invalid = emails.find((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (invalid) throw new Error(`not a valid email address: ${invalid}`);

  const eventStart = eventStartEpoch(camp.event.start, camp.event.timeZone);
  if (eventStart !== null && eventStart <= Date.now()) {
    throw new Error('the event has already started — a test copy would arrive too late');
  }

  const session = await campaignSession(camp);
  const res = await createInviteEvent(conn, {
    summary: `[TEST] ${variant.summary}`,
    description: variant.description ?? camp.event.description,
    location: variantJoinUrl(variant, session ?? undefined, camp.event.location),
    start: camp.event.start,
    end: camp.event.end,
    timeZone: camp.event.timeZone,
    emails,
  });

  await markCampaignTestEvent(conn.id, res.id);
  return { eventId: res.id, htmlLink: res.htmlLink, variantId: variant.id, sentTo: emails };
}
