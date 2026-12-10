import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import type { SessionType, SyncDiagnostics, VideoProvider } from '../video/types';
import type { AttendanceActionSnapshot } from './connection';
import {
  publicAttendanceActions,
  type PublicAttendanceActionSnapshot,
} from './attendanceActions';
import { currentWorkspaceId, recordVisible, workspaceForWrite } from './workspaceContext';

export type SessionStatus = 'pending' | 'synced' | 'failed';

/** Simple per-person post-call webhooks, one URL per result. No GHL connection required. */
export interface AttendanceResultWebhooks {
  attended?: string;
  partial?: string;
  noShow?: string;
  notInvited?: string;
}

export type WorkflowAssignmentSource = 'rule' | 'ai' | 'manual';
export type WorkflowAssignmentStatus = 'applied' | 'skipped' | 'failed';

/** One real attempt to put a contact into a GHL workflow. */
export interface WorkflowAssignmentRecord {
  email?: string;
  name?: string;
  workflowId: string;
  workflowName?: string;
  source: WorkflowAssignmentSource;
  ruleId?: string;
  confidence?: number;
  reason?: string;
  status: WorkflowAssignmentStatus;
  error?: string;
  at: number;
}

/** A proposal shown before the operator applies it. */
export interface WorkflowPreviewAssignment {
  email?: string;
  name?: string;
  workflowId: string | null;
  workflowName?: string;
  source: 'rule' | 'ai';
  ruleId?: string;
  confidence?: number;
  reason?: string;
  eligible: boolean;
}

export interface WorkflowPreview {
  generatedAt: number;
  behaviorHash: string;
  assignments: WorkflowPreviewAssignment[];
  rejected?: string[];
  error?: string;
}

export type PublicSessionRecord = Omit<SessionRecord, 'attendanceActions'> & {
  attendanceActions?: PublicAttendanceActionSnapshot;
};

export interface SessionRecord {
  id: string;
  workspaceId?: string;
  provider: VideoProvider;
  sessionType?: SessionType;
  externalId: string;
  joinUrl?: string;
  title: string;
  connectionId?: string;
  /**
   * The after-call setup that runs this call's actions: it supplies the Vibesuite API credentials
   * (or none, for webhook-only setups) and the template the call's copy was taken from.
   */
  attendanceActionSetupId?: string;
  /**
   * Legacy: the Google account whose Vibesuite login ran this call's actions, from before setups.
   * Ignored once `attendanceActionSetupId` is set.
   */
  attendanceActionConnectionId?: string;
  /** The call's own editable copy of the after-call actions. */
  attendanceActions?: AttendanceActionSnapshot;
  /** Simple result → webhook mapping; works even without an action account. */
  attendanceResultWebhooks?: AttendanceResultWebhooks;
  /** Which authorised Zoom host owns this session (user-managed Zoom auth). */
  zoomUserId?: string;
  inviteId?: string;
  listId?: string;
  startTime: string;
  endTime: string;
  status: SessionStatus;
  lastSyncedAt?: number;
  error?: string;
  /** Non-fatal notes from the provider, e.g. why polls and Q&A are empty. */
  warnings?: string[];
  /** What the last sync tried, so a session that will not sync can explain itself in the panel. */
  syncDiagnostics?: SyncDiagnostics;
  /** Last roster revision delivered successfully; an unchanged result is not resent. */
  rosterRevision?: string;
  rosterSentAt?: number;
  /** When "Send results" last ran for this call (tags, workflows, webhooks, export). */
  lastDispatchedAt?: number;
  /** Why the last roster delivery failed — surfaced so it is not a silent loss. */
  rosterError?: string;
  /** Every workflow assignment attempt, newest first, for the session detail. */
  workflowAssignments?: WorkflowAssignmentRecord[];
  /** Last AI/deterministic proposal set, kept so the operator can review it. */
  workflowPreview?: WorkflowPreview;
  workflowAssignedAt?: number;
  /** Content hash of the last automatic AI routing run; an unchanged report is not re-sent. */
  workflowAiHash?: string;
  samplePayload?: unknown;
  createdAt: number;
}

export async function createSession(input: Omit<SessionRecord, 'id' | 'status' | 'createdAt'>): Promise<SessionRecord> {
  const workspaceId = workspaceForWrite();
  const rec: SessionRecord = {
    ...input,
    workspaceId,
    id: randomUUID(),
    status: 'pending',
    createdAt: Date.now(),
  };
  await redis
    .multi()
    .sadd(REDIS_KEYS.sessionsIndex(), rec.id)
    .sadd(REDIS_KEYS.workspaceSessions(workspaceId), rec.id)
    .set(REDIS_KEYS.session(rec.id), JSON.stringify(rec))
    .exec();
  return rec;
}

export async function getSession(id: string): Promise<SessionRecord | null> {
  const raw = await redis.get(REDIS_KEYS.session(id));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as SessionRecord;
    return recordVisible(rec.workspaceId) ? rec : null;
  } catch {
    return null;
  }
}

export async function saveSession(rec: SessionRecord): Promise<void> {
  if (!rec.workspaceId) rec.workspaceId = workspaceForWrite();
  await redis
    .multi()
    .sadd(REDIS_KEYS.workspaceSessions(rec.workspaceId), rec.id)
    .set(REDIS_KEYS.session(rec.id), JSON.stringify(rec))
    .exec();
}

/** Browser-safe session: the encrypted call-report token never leaves the server. */
export function publicSession(session: SessionRecord): PublicSessionRecord {
  const { attendanceActions, ...rest } = session;
  return {
    ...rest,
    ...(attendanceActions ? { attendanceActions: publicAttendanceActions(attendanceActions) } : {}),
  };
}

export async function listSessions(): Promise<SessionRecord[]> {
  const workspaceId = currentWorkspaceId();
  let ids = workspaceId
    ? await redis.smembers(REDIS_KEYS.workspaceSessions(workspaceId))
    : await redis.smembers(REDIS_KEYS.sessionsIndex());
  if (workspaceId === 'default') {
    ids = await redis.smembers(REDIS_KEYS.sessionsIndex());
  }
  const recs = await Promise.all(
    ids.map(async (id) => {
      const raw = await redis.get(REDIS_KEYS.session(id));
      if (!raw) return null;
      try {
        const rec = JSON.parse(raw) as SessionRecord;
        return recordVisible(rec.workspaceId) ? rec : null;
      } catch {
        return null;
      }
    })
  );
  return recs.filter((r): r is SessionRecord => r !== null).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteSession(id: string): Promise<void> {
  const rec = await getSession(id);
  if (!rec) return;
  const multi = redis
    .multi()
    .srem(REDIS_KEYS.sessionsIndex(), id)
    .del(REDIS_KEYS.session(id))
    .del(REDIS_KEYS.attendance(id));
  if (rec.workspaceId) multi.srem(REDIS_KEYS.workspaceSessions(rec.workspaceId), id);
  await multi.exec();
}
