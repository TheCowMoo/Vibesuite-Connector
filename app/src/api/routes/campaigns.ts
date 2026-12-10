import type { FastifyInstance } from 'fastify';
import {
  CampaignSchema,
  computeAllocation,
  distributionMode,
  invitedByDeadline,
  planSchedule,
  sharePercents,
  type Campaign,
  type CampaignSender,
} from '../../domain/campaign';
import { resolveSendPlan, stopTimeError } from '../../domain/campaignLifecycle';
import { applyCampaignZoomHost } from '../../domain/campaignZoom';
import { getZoomAccount } from '../../domain/zoomStore';
import {
  acquireCampaignCopySuggestionLock,
  acquireCampaignTestCopyLock,
  countRecipients,
  createCampaign,
  deleteCampaign,
  getCampaign,
  getCampaignSender,
  getRecipients,
  listCampaigns,
  queueLength,
  releaseCampaignCopySuggestionLock,
  saveCampaign,
} from '../../domain/campaignStore';
import { sendCampaignBatch, sendCampaignTestCopy, startCampaign, endCampaign } from '../../domain/campaignDispatch';
import { campaignVariants, mirrorPrimaryVariant } from '../../domain/campaignVariants';
import { getSenderProfile } from '../../domain/senderStore';
import { dailyCapFor } from '../../domain/senderLoad';
import { getList } from '../../domain/listStore';
import { getSession } from '../../domain/sessionStore';
import { getConnection } from '../../domain/connectionStore';
import { getInvitedEmails } from '../../domain/inviteStore';
import { buildAudience } from '../../domain/audience';
import { collectCampaignStats } from '../../domain/campaignStatsCollect';
import { collectCampaignVerification } from '../../domain/campaignVerification';
import { clearCampaignVerification } from '../../domain/listVerificationStore';
import { collectCampaignCrm } from '../../domain/campaignCrmCollect';
import { buildCampaignCrmTable } from '../../domain/campaignCrmExport';
import { CRM_RSVP_FILTERS, type CampaignCrmQuery } from '../../domain/campaignCrm';
import { defaultCampaignCrmNote, normalizeFollowUp, normalizeNote } from '../../domain/campaignNotes';
import { deleteCampaignCrmNote, saveCampaignCrmNote } from '../../domain/campaignNotesStore';
import { toCsv } from '../../domain/statsExport';
import { getAuthUser, getRequestWorkspace, requireRole } from '../middleware/requireAuth';
import { requireWorkspaceFeature } from '../middleware/workspacePlan';
import { getWorkspace } from '../../domain/workspaceStore';
import { bumpWorkspaceUsage } from '../../domain/workspaceStore';
import { sanitizeDescription } from '../../lib/richText';
import { getAiSettings } from '../../domain/aiSettings';
import { getAllKnowledge } from '../../domain/knowledgeStore';
import { retrieveContext } from '../../domain/retrieval';
import { AiJsonError, generateJson } from '../../lib/ai';
import { logger } from '../../lib/logger';
import { zodFieldErrors } from '../../lib/fieldErrors';
import {
  buildCopyEvidence,
  type CopyObjective,
  type CopySuggestionMode,
} from '../../domain/copyEvidence';
import { COPY_COACH_PRIVACY } from '../../domain/copyResearch';
import { collectCopyPatterns } from '../../domain/copyPatternsCollect';
import { researchCopyBestPractices } from '../../domain/copyWebResearch';
import {
  buildCopySuggestionPrompt,
  COPY_SUGGESTION_SYSTEM,
  sanitizeCopySuggestions,
} from '../../domain/copySuggestions';

function sanitizeCampaignCopy<
  T extends { event: { description?: string }; copyVariants?: Array<{ description?: string }> },
>(camp: T): T {
  return {
    ...camp,
    event: {
      ...camp.event,
      description: sanitizeDescription(camp.event.description),
    },
    ...(camp.copyVariants
      ? {
          copyVariants: camp.copyVariants.map((variant) => ({
            ...variant,
            description: sanitizeDescription(variant.description),
          })),
        }
      : {}),
  } as T;
}

/** A campaign may only point at records in its own workspace. */
async function campaignReferenceError(camp: Pick<Campaign, 'listId' | 'senders' | 'sessionId'>): Promise<string | undefined> {
  if (!(await getList(camp.listId))) return 'that contact list is not available in this workspace';
  for (const sender of camp.senders) {
    if (!(await getConnection(sender.connectionId))) {
      return 'one of the selected sending accounts is not available in this workspace';
    }
  }
  if (camp.sessionId && !(await getSession(camp.sessionId))) {
    return 'that call is not available in this workspace';
  }
  return undefined;
}

async function withStats(camp: Campaign): Promise<Record<string, unknown>> {
  const [counts, queues, counters] = await Promise.all([
    countRecipients(camp.id),
    Promise.all(camp.senders.map((s) => queueLength(camp.id, s.connectionId))),
    Promise.all(camp.senders.map((s) => getCampaignSender(camp.id, s.connectionId))),
  ]);

  const perSender = camp.senders.map((s, i) => ({
    connectionId: s.connectionId,
    enabled: s.enabled,
    quota: s.quota,
    share: s.share,
    priority: s.priority,
    queued: queues[i],
    sent: counters[i].sent,
    failed: counters[i].failed,
    lastBatchAt: s.lastBatchAt,
    nextBatchAt: s.nextBatchAt,
  }));

  // The card is a campaign-wide summary. Show a next-round chip only when every account with queued
  // work is actually waiting; if any account is due now, there is no campaign-wide wait to show.
  const now = Date.now();
  const effectiveNext = (s: Campaign['senders'][number]): number | undefined =>
    camp.eventBatchSize ? (s.nextBatchAt ?? camp.nextBatchAt) : undefined;
  const dueQueued = camp.senders.some((s, i) => {
    if (!s.enabled || queues[i] <= 0) return false;
    const at = effectiveNext(s);
    return at === undefined || at <= now;
  });
  const upcoming = camp.senders
    .map((sender, i) => ({ sender, queued: queues[i] }))
    .filter(({ sender, queued }) => sender.enabled && queued > 0)
    .map(({ sender }) => effectiveNext(sender))
    .filter((at): at is number => typeof at === 'number' && at > now);
  const nextBatchAt = camp.eventBatchSize && (camp.status === 'active' || camp.status === 'paused') && !dueQueued && upcoming.length
    ? Math.min(...upcoming)
    : undefined;

  return { ...camp, counts, perSender, nextBatchAt };
}

async function refreshed(id: string): Promise<Record<string, unknown> | null> {
  const camp = await getCampaign(id);
  return camp ? withStats(camp) : null;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The stop-time rules, applied to whatever is about to be stored.
 *
 * Shares `stopTimeError()` with the wizard's `resolveSendPlan()`, so a deadline the API accepts and
 * one the UI accepts are judged by the same code.
 */
function sendByError(c: { sendByAt?: number; scheduledStartAt?: number }, now: number): string | undefined {
  return stopTimeError(c, now);
}

const CRM_RSVP_FILTER_SET = new Set<string>(CRM_RSVP_FILTERS);
const CRM_ZOOM_FILTERS = new Set(['attended', 'partial', 'didnt_join', 'walk_in', 'not_tracked', 'not_invited']);
const CRM_SEND_FILTERS = new Set(['sent', 'pending', 'failed', 'walk_in']);
const CRM_FOLLOW_UP_FILTERS = new Set(['none', 'todo', 'contacted', 'done']);
const CRM_SORTS = new Set(['name', 'rsvp', 'zoom', 'sent']);

function crmString(value: unknown, max = 300): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

/**
 * Reply is the one multi-select CRM filter: accept `rsvp=accepted,tentative` and repeated
 * `rsvp=...` parameters, keep known statuses only, and store one canonical comma-separated list.
 */
function crmRsvpFilter(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value : [value];
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    for (const part of item.split(',')) {
      const token = part.trim();
      if (CRM_RSVP_FILTER_SET.has(token)) out.add(token);
    }
  }
  return out.size ? Array.from(out).join(',') : undefined;
}

function parseCampaignCrmQuery(raw: unknown): CampaignCrmQuery {
  const q = (raw || {}) as Record<string, unknown>;
  const text = crmString(q.q, 200);
  const rsvp = crmRsvpFilter(q.rsvp);
  const zoom = crmString(q.zoom, 30);
  const send = crmString(q.send, 30);
  const followUp = crmString(q.followUp, 30);
  const sender = crmString(q.sender, 120);
  const variant = crmString(q.variant, 20);
  const sort = crmString(q.sort, 30);
  const offset = Number(q.offset ?? 0);
  const limit = Number(q.limit ?? 50);

  return {
    ...(text ? { q: text } : {}),
    ...(rsvp ? { rsvp } : {}),
    ...(zoom && CRM_ZOOM_FILTERS.has(zoom) ? { zoom } : {}),
    ...(send && CRM_SEND_FILTERS.has(send) ? { send } : {}),
    ...(followUp && CRM_FOLLOW_UP_FILTERS.has(followUp) ? { followUp } : {}),
    ...(sender ? { sender } : {}),
    ...(variant ? { variant } : {}),
    ...(sort && CRM_SORTS.has(sort) ? { sort } : {}),
    offset: Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0,
    limit: Number.isFinite(limit) ? Math.min(200, Math.max(1, Math.floor(limit))) : 50,
  };
}

export async function campaignRoutes(app: FastifyInstance): Promise<void> {
  const guard = { preHandler: requireRole('owner', 'admin') };

  app.get('/api/campaigns', async () => {
    const camps = await listCampaigns();
    return { campaigns: await Promise.all(camps.map(withStats)) };
  });

  app.get('/api/campaigns/:id', async (req, reply) => {
    const camp = await getCampaign((req.params as { id: string }).id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    return { campaign: await withStats(camp) };
  });

  app.get('/api/campaigns/:id/recipients', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await getCampaign(id))) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }

    const q = req.query as { status?: string; connectionId?: string; limit?: string; offset?: string };
    let recs = await getRecipients(id);
    if (q.status) recs = recs.filter((r) => r.status === q.status);
    if (q.connectionId) recs = recs.filter((r) => r.connectionId === q.connectionId);

    const total = recs.length;
    const offset = Math.max(0, Number(q.offset ?? 0) || 0);
    const limit = Math.min(500, Math.max(1, Number(q.limit ?? 100) || 100));
    return { total, offset, recipients: recs.slice(offset, offset + limit) };
  });

  /** Per-person campaign CRM: RSVP, send facts, Zoom behavior, names, history and notes. */
  app.get('/api/campaigns/:id/crm', async (req, reply) => {
    const camp = await getCampaign((req.params as { id: string }).id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    return collectCampaignCrm(camp, parseCampaignCrmQuery(req.query));
  });

  /** All rows matching the current filters, not just the current page. */
  app.get('/api/campaigns/:id/crm/export', async (req, reply) => {
    const camp = await getCampaign((req.params as { id: string }).id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    const result = await collectCampaignCrm(camp, parseCampaignCrmQuery(req.query), { paginate: false });
    const table = buildCampaignCrmTable(result.rows, camp.name);
    const slug = camp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'campaign';
    const date = new Date().toISOString().slice(0, 10);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="vibesuite-campaign-people-${slug}-${date}.csv"`);
    return reply.send(toCsv(table));
  });

  /** Campaign-scoped notes/follow-up. Viewers can annotate; sending remains owner/admin only. */
  app.patch(
    '/api/campaigns/:id/crm/notes',
    { preHandler: requireRole('owner', 'admin', 'member') },
    async (req, reply) => {
      const camp = await getCampaign((req.params as { id: string }).id);
      if (!camp) {
        reply.code(404).send({ error: 'campaign not found' });
        return;
      }

      const b = (req.body || {}) as { personKey?: unknown; followUp?: unknown; note?: unknown };
      const personKey = typeof b.personKey === 'string' ? b.personKey.trim() : '';
      if (!personKey || personKey.length > 320) {
        reply.code(400).send({ error: 'personKey is required' });
        return;
      }
      const followUp = b.followUp === undefined ? 'none' : normalizeFollowUp(b.followUp);
      if (!followUp) {
        reply.code(400).send({ error: 'followUp must be none, todo, contacted or done' });
        return;
      }
      const note = normalizeNote(b.note);
      if (note === null) {
        reply.code(400).send({ error: 'note must be 2000 characters or fewer' });
        return;
      }

      if (followUp === 'none' && !note) {
        await deleteCampaignCrmNote(camp.id, personKey);
        return { ok: true, note: defaultCampaignCrmNote() };
      }

      const user = getAuthUser(req);
      const saved = await saveCampaignCrmNote(camp.id, personKey, {
        followUp,
        note,
        updatedBy: user ? (user.name || user.email) : 'panel',
      });
      return { ok: true, note: saved };
    },
  );

  /** Capacity estimate: how long the frozen audience takes across the chosen senders. */
  app.get('/api/campaigns/:id/plan', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }

    const q = req.query as { total?: string; startDate?: string };
    const counts = await countRecipients(id);

    // Once sending has started, the queues are the truth: recipients may have moved between
    // accounts, and the original percentages no longer describe who is left. Before that, use
    // the live audience and the configured split.
    const queues = await Promise.all(camp.senders.map((s) => queueLength(id, s.connectionId)));
    let total: number;
    let allocation: Record<string, number>;
    if (camp.startedAt) {
      allocation = {};
      camp.senders.forEach((s, i) => {
        allocation[s.connectionId] = queues[i];
      });
      total = Object.values(allocation).reduce((a, n) => a + n, 0);
    } else {
      // A draft has nothing frozen yet, so count the live audience. Without this the planner walks
      // zero days, and the UI cannot say how long a send will take before it has started — which is
      // the only moment the estimate is actually useful.
      total = counts.total;
      if (total === 0) {
        const list = await getList(camp.listId);
        if (list && list.result) {
          const invited = camp.includeAlreadyInvited ? new Set<string>() : await getInvitedEmails(camp.listId);
          total = buildAudience(list.result, camp.segments, invited).emails.length;
        }
      }
      if (total === 0) total = Math.max(0, Number(q.total ?? 0) || 0);
      allocation = computeAllocation(total, camp.senders);
    }
    const startDate = q.startDate && /^\d{4}-\d{2}-\d{2}$/.test(q.startDate) ? q.startDate : todayISO();

    const senders = await Promise.all(
      camp.senders
        .filter((s) => s.enabled)
        .map(async (s) => ({ connectionId: s.connectionId, profile: await getSenderProfile(s.connectionId) })),
    );

    const plan = planSchedule({ total, senders, startDate, allocation });
    const byDeadline = camp.sendByAt !== undefined ? invitedByDeadline(plan, camp.sendByAt) : null;
    const senderCaps = senders.map((s) => ({
      connectionId: s.connectionId,
      dailyCap: s.profile.dailyCap,
      capToday: dailyCapFor(s.profile, todayISO()),
      mode: s.profile.mode,
    }));
    return {
      total,
      startDate,
      dailyCapacity: plan.days.length ? plan.days[0].total : 0,
      ...plan,
      // Computed here, against timestamps, so the UI does not have to guess at UTC vs local dates.
      byDeadline,
      shortfall: byDeadline === null ? 0 : Math.max(0, total - byDeadline),
      allocation,
      percents: sharePercents(camp.senders),
      spread: distributionMode(camp.senders),
      senderCaps,
    };
  });

  /**
   * The same estimate as `/api/campaigns/:id/plan`, for a campaign that does not exist yet.
   *
   * Reuses `buildAudience()` (exactly what Begin sending freezes) and `planSchedule()`, so the pace
   * an operator is shown while filling in the wizard is the pace the send will actually follow.
   */
  app.post('/api/campaigns/plan-preview', async (req, reply) => {
    type RawSender = { connectionId?: string; share?: number; quota?: number; enabled?: boolean };
    const b = (req.body || {}) as {
      listId?: string;
      segments?: string[];
      connectionIds?: string[];
      senders?: RawSender[];
      startDate?: string;
      stopBy?: number;
      includeAlreadyInvited?: boolean;
    };

    if (!b.listId) {
      reply.code(400).send({ error: 'pick a contact list first' });
      return;
    }
    const list = await getList(b.listId);
    if (!list || !list.result) {
      reply.code(400).send({ error: 'list has no segmentation result — run Segment first' });
      return;
    }

    const invited = b.includeAlreadyInvited ? new Set<string>() : await getInvitedEmails(b.listId);
    const audience = buildAudience(list.result, b.segments ?? [], invited);
    const total = audience.emails.length;

    // The wizard sends percentage-bearing sender rows. Older callers only send connectionIds;
    // those default to equal shares, which keeps the preview identical to the actual send.
    const supplied: RawSender[] =
      Array.isArray(b.senders) && b.senders.length
        ? b.senders
        : (b.connectionIds ?? []).map((connectionId) => ({ connectionId }));
    const requested: CampaignSender[] = [];
    const seen = new Set<string>();
    for (const raw of supplied) {
      const connectionId = typeof raw.connectionId === 'string' ? raw.connectionId.trim() : '';
      if (!connectionId || seen.has(connectionId)) continue;
      seen.add(connectionId);
      const share = Number(raw.share);
      const quota = Number(raw.quota);
      requested.push({
        connectionId,
        enabled: raw.enabled !== false,
        ...(Number.isFinite(share) ? { share: Math.max(0, share) } : {}),
        ...(Number.isFinite(quota) && quota > 0 ? { quota: Math.floor(quota) } : {}),
        priority: 5,
      });
    }

    const allocation = computeAllocation(total, requested);
    const senders = await Promise.all(
      requested
        .filter((s) => s.enabled)
        .map(async (s) => ({ connectionId: s.connectionId, profile: await getSenderProfile(s.connectionId) })),
    );

    const startDate = b.startDate && /^\d{4}-\d{2}-\d{2}$/.test(b.startDate) ? b.startDate : todayISO();
    const plan = planSchedule({ total, senders, startDate, allocation });

    const stopBy = Number(b.stopBy);
    const byDeadline = Number.isFinite(stopBy) ? invitedByDeadline(plan, stopBy) : null;
    const senderCaps = senders.map((s) => ({
      connectionId: s.connectionId,
      dailyCap: s.profile.dailyCap,
      capToday: dailyCapFor(s.profile, todayISO()),
      mode: s.profile.mode,
    }));

    return {
      total,
      startDate,
      dailyCapacity: plan.days.length ? plan.days[0].total : 0,
      ...plan,
      byDeadline,
      shortfall: byDeadline === null ? 0 : Math.max(0, total - byDeadline),
      allocation,
      percents: sharePercents(requested),
      spread: distributionMode(requested),
      alreadyInvited: audience.alreadyInvited.length,
      senderCaps,
    };
  });

  /** Sends, RSVP funnel and session attendance — attributed per sending mailbox. */
  app.get('/api/campaigns/:id/stats', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }

    const [stats, verification] = await Promise.all([
      collectCampaignStats(camp),
      collectCampaignVerification(camp),
    ]);
    return { stats, verification, sessionId: camp.sessionId ?? null };
  });

  /** Pre-send email verification for this campaign's frozen audience. */
  app.get('/api/campaigns/:id/verification', async (req, reply) => {
    const camp = await getCampaign((req.params as { id: string }).id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    return { verification: await collectCampaignVerification(camp) };
  });

  app.post('/api/campaigns', guard, async (req, reply) => {
    const schema = CampaignSchema.omit({ id: true, createdAt: true });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      reply.code(400).send({ error: 'invalid campaign', details: zodFieldErrors(parsed.error) });
      return;
    }

    // Variant A is the base copy; keep the legacy event fields in step with it so cards, attendance
    // labels and older clients all read the same subject.
    const data = sanitizeCampaignCopy(mirrorPrimaryVariant(parsed.data));
    // The stored mode is a summary of the split; the percentages are the source of truth.
    data.distribution = { mode: distributionMode(data.senders) };
    const stopProblem = sendByError(data, Date.now());
    if (stopProblem) {
      reply.code(400).send({ error: stopProblem });
      return;
    }
    const referenceError = await campaignReferenceError(data);
    if (referenceError) {
      reply.code(400).send({ error: referenceError });
      return;
    }

    const camp = await createCampaign(data);
    if (camp.workspaceId) await bumpWorkspaceUsage(camp.workspaceId, 'campaignsCreated');
    if (camp.zoomUserId) {
      // Also stamps the linked session, so attendance sync knows whose Zoom to read.
      await applyCampaignZoomHost({ campaign: camp, zoomUserId: camp.zoomUserId, previousZoomUserId: undefined });
    }
    return { ok: true, campaign: await withStats(camp) };
  });

  app.patch('/api/campaigns/:id', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status === 'active') {
      reply.code(400).send({ error: 'pause the campaign before editing it' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;

    // Who gets invited, when the event is, and from which list are frozen when sending begins
    // (audience, queues and calendar events are all built from them). Before that, everything is
    // editable; after it, these fields must stay as they are.
    if (camp.startedAt) {
      const sameEventTime = (field: 'start' | 'end' | 'timeZone'): boolean => {
        const ev = body.event as Record<string, unknown> | undefined;
        return !ev || !(field in ev) || ev[field] === camp.event[field];
      };
      const frozen =
        ('listId' in body && body.listId !== camp.listId)
        || ('segments' in body && JSON.stringify(body.segments) !== JSON.stringify(camp.segments))
        || ('includeAlreadyInvited' in body && body.includeAlreadyInvited !== camp.includeAlreadyInvited)
        || !sameEventTime('start') || !sameEventTime('end') || !sameEventTime('timeZone');
      if (frozen) {
        reply.code(400).send({
          error: 'the list, groups and event time are fixed once sending has started; create a new campaign instead',
        });
        return;
      }
    }

    const clearBatching = body.eventBatchSize === null;
    const resetBatchTimers = body.resetBatchTimers === true;
    const merged = { ...camp, ...body, id: camp.id, createdAt: camp.createdAt } as Record<string, unknown>;
    // `null` clears an optional field; Zod optionals reject null, so drop the key instead.
    for (const key of ['sendByAt', 'scheduledStartAt', 'sessionId', 'zoomUserId', 'copyVariants'] as const) {
      if (body[key] === null) delete merged[key];
    }
    if (clearBatching) {
      // `null` is the explicit "turn batching off" signal. Delete the optional fields before the
      // schema sees them, because Zod optional numbers reject null rather than treating it as absent.
      delete merged.eventBatchSize;
      delete merged.batchDelayMinutes;
      delete merged.batchSizeMode;
      delete merged.nextBatchAt;
      delete merged.lastBatchAt;
      if (Array.isArray(merged.senders)) {
        merged.senders = (merged.senders as Array<Record<string, unknown>>).map((sender) => {
          const copy = { ...sender };
          delete copy.lastBatchAt;
          delete copy.nextBatchAt;
          return copy;
        });
      }
    } else {
      if (resetBatchTimers && Array.isArray(merged.senders)) {
        merged.senders = (merged.senders as Array<Record<string, unknown>>).map((sender) => {
          const copy = { ...sender };
          delete copy.lastBatchAt;
          delete copy.nextBatchAt;
          return copy;
        });
      }
      if (body.batchDelayMinutes === null) delete merged.batchDelayMinutes;
      if (body.batchSizeMode === null) delete merged.batchSizeMode;
    }
    const parsed = CampaignSchema.safeParse(merged);
    if (!parsed.success) {
      reply.code(400).send({ error: 'invalid campaign', details: zodFieldErrors(parsed.error) });
      return;
    }

    if ('copyVariants' in body && camp.startedAt) {
      reply.code(400).send({ error: 'copy variants are frozen once sending has started' });
      return;
    }

    // Only judge the stop time when this edit actually touched it, so renaming a paused campaign
    // whose deadline has already lapsed stays possible.
    if ('sendByAt' in body || 'scheduledStartAt' in body) {
      const stopProblem = sendByError(parsed.data, Date.now());
      if (stopProblem) {
        reply.code(400).send({ error: stopProblem });
        return;
      }
    }

    const next = (() => {
      const previous = new Map(camp.senders.map((s) => [s.connectionId, s]));
      const senders = parsed.data.senders.map((sender) => {
        const before = previous.get(sender.connectionId);
        return before && !clearBatching && !resetBatchTimers
          ? {
              ...sender,
              lastBatchAt: sender.lastBatchAt ?? before.lastBatchAt,
              nextBatchAt: sender.nextBatchAt ?? before.nextBatchAt,
            }
          : sender;
      });
      return sanitizeCampaignCopy(mirrorPrimaryVariant({ ...parsed.data, senders }));
    })();
    next.distribution = { mode: distributionMode(next.senders) };
    const referenceError = await campaignReferenceError(next);
    if (referenceError) {
      reply.code(400).send({ error: referenceError });
      return;
    }
    await saveCampaign(next);
    if ('zoomUserId' in body) {
      await applyCampaignZoomHost({
        campaign: next,
        zoomUserId: next.zoomUserId,
        previousZoomUserId: camp.zoomUserId,
      });
    }
    return { ok: true, campaign: await withStats(next) };
  });

  /**
   * Send one variant's copy as a real calendar invite to test addresses.
   *
   * No queue, recipient, cap, stat or invited-set changes: this is a test, not a send. The event is
   * marked `[TEST]` and its RSVPs are ignored by the sync pipeline.
   */
  app.post('/api/campaigns/:id/test-copy', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status === 'completed' || camp.status === 'ended') {
      reply.code(400).send({ error: 'this campaign has finished; create a new one to test copy' });
      return;
    }

    const body = (req.body || {}) as { emails?: unknown; variantId?: string; connectionId?: string };
    if (!Array.isArray(body.emails) || !body.emails.length) {
      reply.code(400).send({ error: 'emails must be a non-empty array' });
      return;
    }
    if (!(await acquireCampaignTestCopyLock(id))) {
      reply.code(429).send({ error: 'a test copy was just sent — wait a few seconds and try again' });
      return;
    }

    try {
      const result = await sendCampaignTestCopy(camp, {
        emails: body.emails.map(String),
        variantId: body.variantId,
        connectionId: body.connectionId,
      });
      return { ok: true, ...result };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  /**
   * AI copy suggestions for a campaign that has not started sending.
   *
   * Read-only: this never saves. The operator chooses a suggestion, edits it in the existing Edit
   * copy modal and presses Save copy. That keeps the human in the loop and reuses the PATCH guard.
   */
  app.post('/api/campaigns/:id/copy-suggestions', guard, async (req, reply) => {
    if (!(await requireWorkspaceFeature(req, reply, 'ai'))) return;
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.startedAt || (camp.status !== 'draft' && camp.status !== 'scheduled')) {
      reply.code(400).send({ error: 'campaign copy is frozen once sending has started' });
      return;
    }

    const body = (req.body || {}) as {
      mode?: unknown;
      objective?: unknown;
      count?: unknown;
      researchWeb?: unknown;
    };
    const mode: CopySuggestionMode =
      body.mode === 'challenger' || body.mode === 'both' ? body.mode : 'improve';
    const objective: CopyObjective =
      body.objective === 'replies' || body.objective === 'show_up' ? body.objective : 'balanced';
    const requestedCount = Number(body.count);
    const count = Number.isFinite(requestedCount)
      ? Math.max(1, Math.min(3, Math.floor(requestedCount)))
      : 3;

    const settings = await getAiSettings();
    if (!settings || !settings.apiKey) {
      reply.code(400).send({ error: 'AI not configured. Set it in Settings → AI.' });
      return;
    }

    if (!(await acquireCampaignCopySuggestionLock(id))) {
      reply.code(429).send({ error: 'copy suggestions are already being generated for this campaign — wait a moment' });
      return;
    }

    try {
      const [stats, list, kb, patterns] = await Promise.all([
        collectCampaignStats(camp),
        getList(camp.listId),
        getAllKnowledge(),
        collectCopyPatterns().catch((err) => {
          logger.warn({ err, campaignId: id }, 'copy pattern analysis unavailable');
          return null;
        }),
      ]);
      const evidence = buildCopyEvidence(camp, stats, objective);
      const context = retrieveContext(kb, `${list?.criteria ?? ''} ${list?.name ?? ''}`);
      const webResearch = body.researchWeb === true ? await researchCopyBestPractices(objective) : null;
      const prompt = buildCopySuggestionPrompt({
        evidence,
        knowledgeContext: context,
        mode,
        objective,
        count,
        ...(patterns ? { historicalPatterns: patterns } : {}),
        ...(webResearch ? { webResearch } : {}),
      });

      const raw = await generateJson<unknown>(settings, COPY_SUGGESTION_SYSTEM, prompt, {
        maxTokens: 2600,
        jsonMode: true,
      });
      const suggestions = sanitizeCopySuggestions(
        raw,
        campaignVariants(camp).map((variant) => ({
          summary: variant.summary,
          description: variant.description,
        })),
        mode,
        count,
        webResearch?.sources.map((source) => source.id),
      );

      return {
        suggestions,
        evidence,
        patterns,
        webResearch,
        research: {
          curated: true,
          historical: !!(patterns && patterns.patterns.length),
          web: !!webResearch?.available,
        },
        privacy: COPY_COACH_PRIVACY,
        generatedAt: Date.now(),
      };
    } catch (err) {
      await releaseCampaignCopySuggestionLock(id).catch(() => undefined);
      if (err instanceof AiJsonError) {
        reply.code(502).send({ error: 'The AI returned unusable copy suggestions. Try again or use a model with JSON mode.' });
        return;
      }
      logger.warn({ err, campaignId: id }, 'copy suggestions failed');
      const detail = ((err as Error).message || 'unknown error').replace(
        /([?&](?:key|api_key)=)[^&\s]+/gi,
        '$1***',
      );
      reply.code(502).send({ error: `The AI could not draft copy: ${detail}` });
    }
  });

  app.delete('/api/campaigns/:id', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!(await getCampaign(id))) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    await clearCampaignVerification(id);
    await deleteCampaign(id);
    return { ok: true };
  });

  /** Freeze the audience and partition it across the chosen mailboxes. */
  app.post('/api/campaigns/:id/start', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    try {
      const workspace = await getWorkspace(getRequestWorkspace(req).workspaceId);
      if (!workspace) {
        reply.code(404).send({ error: 'workspace not found' });
        return;
      }
      const active = (await listCampaigns()).filter((campaign) => campaign.status === 'active');
      if (active.length >= workspace.plan.limits.maxActiveCampaigns) {
        reply.code(403).send({
          error: `This workspace can run ${workspace.plan.limits.maxActiveCampaigns} active campaigns on the ${workspace.plan.tier} plan.`,
        });
        return;
      }
      const res = await startCampaign(id);
      return { ok: true, ...res, campaign: await refreshed(id) };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
      return;
    }
  });

  /** Send one batch right now, respecting every mailbox daily cap/window/cooldown. */
  app.post('/api/campaigns/:id/send', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;

    try {
      const res = await sendCampaignBatch(id);
      return { ok: true, ...res, campaign: await refreshed(id) };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
      return;
    }
  });

  app.post('/api/campaigns/:id/pause', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    camp.status = 'paused';
    await saveCampaign(camp);
    return { ok: true, campaign: await withStats(camp) };
  });

  app.post('/api/campaigns/:id/resume', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    camp.status = 'active';
    await saveCampaign(camp);
    return { ok: true, campaign: await withStats(camp) };
  });

  /** Put a draft or paused campaign on a timer, with an optional deadline. */
  app.post('/api/campaigns/:id/schedule', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status === 'active' || camp.status === 'completed' || camp.status === 'ended') {
      reply.code(400).send({ error: 'only a draft or paused campaign can be scheduled' });
      return;
    }

    const b = (req.body || {}) as { startAt?: number; sendByAt?: number };
    const plan = resolveSendPlan({
      startMode: 'later',
      startAt: b.startAt ?? undefined,
      stopBy: b.sendByAt ?? undefined,
      now: Date.now(),
    });
    if (plan.error) {
      reply.code(400).send({ error: plan.error });
      return;
    }

    camp.scheduledStartAt = plan.scheduledStartAt;
    camp.sendByAt = plan.sendByAt;
    camp.status = 'scheduled';
    camp.lastError = undefined;
    await saveCampaign(camp);

    return { ok: true, campaign: await withStats(camp) };
  });

  /** Take a campaign back off the timer. It returns to being a draft, not an ended one. */
  app.post('/api/campaigns/:id/unschedule', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status !== 'scheduled') {
      reply.code(400).send({ error: 'this campaign is not scheduled' });
      return;
    }

    camp.status = 'draft';
    camp.scheduledStartAt = undefined;
    camp.lastError = undefined;
    await saveCampaign(camp);

    return { ok: true, campaign: await withStats(camp) };
  });

  /**
   * Add, change or clear the stop time on its own.
   *
   * This is what makes "begin now, stop on Friday" possible: before it, a deadline could only be
   * attached while scheduling a *future* start, so a running campaign could never be bounded.
   */
  app.post('/api/campaigns/:id/deadline', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status === 'ended' || camp.status === 'completed') {
      reply.code(400).send({ error: 'this campaign has already finished' });
      return;
    }

    const b = (req.body || {}) as { sendByAt?: number | null };

    // Absent or null clears the deadline; the scheduler then simply stops ending the campaign.
    if (b.sendByAt === undefined || b.sendByAt === null) {
      camp.sendByAt = undefined;
      await saveCampaign(camp);
      return { ok: true, campaign: await withStats(camp) };
    }

    const sendByAt = Number(b.sendByAt);
    if (!Number.isFinite(sendByAt)) {
      reply.code(400).send({ error: 'the stop time is not valid' });
      return;
    }
    const problem = sendByError({ sendByAt, scheduledStartAt: camp.status === 'scheduled' ? camp.scheduledStartAt : undefined }, Date.now());
    if (problem) {
      reply.code(400).send({ error: problem });
      return;
    }

    camp.sendByAt = sendByAt;
    await saveCampaign(camp);
    return { ok: true, campaign: await withStats(camp) };
  });

  /**
   * Choose (or clear) this campaign's Zoom host.
   *
   * One campaign = one webinar = one host. The host itself lives in the shared pool, so several
   * campaigns can reuse the same authorisation, and the linked session is stamped so `syncSession()`
   * reads the right account without a reverse lookup.
   */
  app.post('/api/campaigns/:id/zoom', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status === 'ended' || camp.status === 'completed') {
      reply.code(400).send({ error: 'this campaign has finished' });
      return;
    }

    const b = (req.body || {}) as { zoomUserId?: string | null };
    const next = b.zoomUserId === undefined || b.zoomUserId === null ? undefined : String(b.zoomUserId);

    if (next && !(await getZoomAccount(next))) {
      reply.code(400).send({ error: 'that Zoom account is not connected — connect it first' });
      return;
    }

    const updated = await applyCampaignZoomHost({
      campaign: camp,
      zoomUserId: next,
      previousZoomUserId: camp.zoomUserId,
    });
    return { ok: true, campaign: await withStats(updated) };
  });

  /**
   * Stop sending for good. Anyone already invited keeps their calendar invitation — this only halts
   * future sends, and the untouched recipients stay uninvited.
   */
  app.post('/api/campaigns/:id/end', guard, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const camp = await getCampaign(id);
    if (!camp) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    if (camp.status !== 'active' && camp.status !== 'paused') {
      reply.code(400).send({ error: 'only a running or paused campaign can be ended' });
      return;
    }

    const ended = await endCampaign(id);
    return { ok: true, campaign: ended ? await withStats(ended) : null };
  });
}
