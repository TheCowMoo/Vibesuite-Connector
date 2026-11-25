import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import type { UserRecord, UserRole } from './authStore';
import { getUser, saveUser } from './authStore';
import {
  DEFAULT_WORKSPACE_ID,
  defaultWorkspaceBranding,
  planFor,
  publicWorkspace,
  workspaceSlug,
  type WorkspaceBranding,
  type WorkspaceLimits,
  type WorkspaceMemberRecord,
  type WorkspacePlanTier,
  type WorkspaceRecord,
  type WorkspaceRole,
  type WorkspaceSummary,
} from './workspace';

function readJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export interface CreateWorkspaceInput {
  name: string;
  ownerUserId: string;
  branding?: WorkspaceBranding;
  plan?: WorkspacePlanTier;
}

export interface WorkspaceUsage {
  month: string;
  invitationsSent: number;
  campaignsCreated: number;
}

function currentMonth(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

export async function getWorkspace(id: string): Promise<WorkspaceRecord | null> {
  return readJson<WorkspaceRecord>(await redis.get(REDIS_KEYS.workspace(id)));
}

export async function saveWorkspace(workspace: WorkspaceRecord): Promise<void> {
  workspace.updatedAt = Date.now();
  await redis
    .multi()
    .sadd(REDIS_KEYS.workspacesIndex(), workspace.id)
    .set(REDIS_KEYS.workspace(workspace.id), JSON.stringify(workspace))
    .exec();
}

export async function listAllWorkspaces(): Promise<WorkspaceRecord[]> {
  const ids = await redis.smembers(REDIS_KEYS.workspacesIndex());
  const records = await Promise.all(ids.map((id) => getWorkspace(id)));
  return records
    .filter((w): w is WorkspaceRecord => w !== null)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** The single workspace every pre-workspace installation is migrated into. */
export async function createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceRecord> {
  const now = Date.now();
  const id = randomUUID();
  const workspace: WorkspaceRecord = {
    id,
    name: input.name.trim() || 'Untitled workspace',
    slug: workspaceSlug(input.name),
    status: 'active',
    branding: { ...defaultWorkspaceBranding(), ...(input.branding ?? {}) },
    plan: planFor(input.plan ?? 'trial'),
    billingOwnerId: input.ownerUserId,
    createdBy: input.ownerUserId,
    createdAt: now,
    updatedAt: now,
  };
  await saveWorkspace(workspace);
  await addWorkspaceMember(id, input.ownerUserId, 'owner');
  await appendWorkspaceAudit(id, {
    at: now,
    actor: input.ownerUserId,
    action: 'workspace_created',
    detail: workspace.name,
  });
  return workspace;
}

export async function updateWorkspace(
  id: string,
  patch: Partial<Pick<WorkspaceRecord, 'name' | 'status' | 'branding' | 'plan' | 'billingOwnerId' | 'archivedAt'>>,
): Promise<WorkspaceRecord | null> {
  const workspace = await getWorkspace(id);
  if (!workspace) return null;
  Object.assign(workspace, patch);
  if (patch.branding) workspace.branding = { ...workspace.branding, ...patch.branding };
  if (patch.plan) workspace.plan = patch.plan;
  await saveWorkspace(workspace);
  return workspace;
}

export async function getWorkspaceMember(
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMemberRecord | null> {
  return readJson<WorkspaceMemberRecord>(
    await redis.get(REDIS_KEYS.workspaceMember(workspaceId, userId)),
  );
}

export async function addWorkspaceMember(
  workspaceId: string,
  userId: string,
  role: WorkspaceRole,
  invitedBy?: string,
): Promise<WorkspaceMemberRecord> {
  const existing = await getWorkspaceMember(workspaceId, userId);
  const member: WorkspaceMemberRecord = existing
    ? { ...existing, role, status: 'active', invitedBy: existing.invitedBy ?? invitedBy }
    : { workspaceId, userId, role, status: 'active', invitedBy, joinedAt: Date.now() };
  await redis
    .multi()
    .sadd(REDIS_KEYS.workspaceMembers(workspaceId), userId)
    .sadd(REDIS_KEYS.userWorkspaces(userId), workspaceId)
    .set(REDIS_KEYS.workspaceMember(workspaceId, userId), JSON.stringify(member))
    .exec();
  const user = await getUser(userId);
  if (user && !user.workspaceInitialized) {
    user.workspaceInitialized = true;
    await saveUser(user);
  }
  await appendWorkspaceAudit(workspaceId, {
    at: Date.now(),
    actor: invitedBy || userId,
    action: existing ? 'member_role_changed' : 'member_added',
    detail: `${user?.email || userId}:${role}`,
  });
  return member;
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
  const ids = await redis.smembers(REDIS_KEYS.workspaceMembers(workspaceId));
  const records = await Promise.all(ids.map((id) => getWorkspaceMember(workspaceId, id)));
  return records
    .filter((m): m is WorkspaceMemberRecord => m !== null && m.status === 'active')
    .sort((a, b) => a.joinedAt - b.joinedAt);
}

export async function listUserMemberships(userId: string): Promise<WorkspaceMemberRecord[]> {
  const ids = await redis.smembers(REDIS_KEYS.userWorkspaces(userId));
  const records = await Promise.all(ids.map((id) => getWorkspaceMember(id, userId)));
  return records.filter((m): m is WorkspaceMemberRecord => m !== null && m.status === 'active');
}

export async function listUserWorkspaces(
  userId: string,
  includeArchived = false,
): Promise<WorkspaceSummary[]> {
  const memberships = await listUserMemberships(userId);
  const out: WorkspaceSummary[] = [];
  for (const membership of memberships) {
    const workspace = await getWorkspace(membership.workspaceId);
    if (!workspace) continue;
    if (!includeArchived && workspace.status !== 'active') continue;
    out.push(publicWorkspace(workspace, membership.role));
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function ensureDefaultWorkspace(billingOwnerId?: string): Promise<WorkspaceRecord> {
  const existing = await getWorkspace(DEFAULT_WORKSPACE_ID);
  if (existing) {
    if (billingOwnerId && !existing.billingOwnerId) {
      existing.billingOwnerId = billingOwnerId;
      await saveWorkspace(existing);
    }
    return existing;
  }

  const now = Date.now();
  const workspace: WorkspaceRecord = {
    id: DEFAULT_WORKSPACE_ID,
    name: 'Default workspace',
    slug: 'default',
    status: 'active',
    branding: defaultWorkspaceBranding(),
    plan: planFor('custom'),
    billingOwnerId,
    createdBy: billingOwnerId || 'system',
    createdAt: now,
    updatedAt: now,
  };
  await saveWorkspace(workspace);
  return workspace;
}
export async function removeWorkspaceMember(workspaceId: string, userId: string): Promise<void> {
  await redis
    .multi()
    .srem(REDIS_KEYS.workspaceMembers(workspaceId), userId)
    .srem(REDIS_KEYS.userWorkspaces(userId), workspaceId)
    .del(REDIS_KEYS.workspaceMember(workspaceId, userId))
    .exec();
  await appendWorkspaceAudit(workspaceId, {
    at: Date.now(),
    action: 'member_removed',
    detail: userId,
  });
}

export async function setWorkspaceMemberStatus(
  workspaceId: string,
  userId: string,
  status: 'active' | 'disabled',
): Promise<WorkspaceMemberRecord | null> {
  const member = await getWorkspaceMember(workspaceId, userId);
  if (!member) return null;
  member.status = status;
  await redis.set(REDIS_KEYS.workspaceMember(workspaceId, userId), JSON.stringify(member));
  await appendWorkspaceAudit(workspaceId, {
    at: Date.now(),
    action: status === 'active' ? 'member_enabled' : 'member_disabled',
    detail: userId,
  });
  return member;
}

export async function countWorkspaceOwners(workspaceId: string): Promise<number> {
  return (await listWorkspaceMembers(workspaceId)).filter((m) => m.role === 'owner').length;
}

export async function countWorkspaceMembers(workspaceId: string): Promise<number> {
  return (await listWorkspaceMembers(workspaceId)).length;
}

/**
 * Existing installations had global users and no memberships. On first authentication they join the
 * Default workspace with their legacy role. New invitees join only their invited workspace.
 */
export async function ensureUserWorkspace(user: UserRecord): Promise<WorkspaceMemberRecord | null> {
  const memberships = await listUserMemberships(user.id);
  if (memberships.length) return memberships[0];
  // A user who was explicitly removed from their last workspace must not be silently re-added
  // to the Default workspace on the next request.
  if (user.workspaceInitialized) return null;
  const workspace = await ensureDefaultWorkspace(user.role === 'owner' ? user.id : undefined);
  const role: WorkspaceRole = user.role === 'owner' || user.role === 'admin' ? user.role : 'member';
  return addWorkspaceMember(workspace.id, user.id, role);
}

export async function getWorkspaceUsage(
  workspaceId: string,
  now = Date.now(),
): Promise<WorkspaceUsage> {
  const month = currentMonth(now);
  const raw = await redis.hgetall(REDIS_KEYS.workspaceUsage(workspaceId, month));
  return {
    month,
    invitationsSent: Number(raw?.invitationsSent ?? 0) || 0,
    campaignsCreated: Number(raw?.campaignsCreated ?? 0) || 0,
  };
}

export async function bumpWorkspaceUsage(
  workspaceId: string,
  field: 'invitationsSent' | 'campaignsCreated',
  by = 1,
  now = Date.now(),
): Promise<void> {
  const key = REDIS_KEYS.workspaceUsage(workspaceId, currentMonth(now));
  await redis.multi().hincrby(key, field, by).expire(key, 60 * 60 * 24 * 400).exec();
}

export async function appendWorkspaceAudit(
  workspaceId: string,
  entry: { at: number; actor?: string; action: string; detail?: string },
): Promise<void> {
  const key = REDIS_KEYS.workspaceAudit(workspaceId);
  await redis.multi().lpush(key, JSON.stringify(entry)).ltrim(key, 0, 199).exec();
}

export async function listWorkspaceAudit(
  workspaceId: string,
  limit = 50,
): Promise<Array<{ at: number; actor?: string; action: string; detail?: string }>> {
  const raw = await redis.lrange(REDIS_KEYS.workspaceAudit(workspaceId), 0, Math.max(0, limit - 1));
  return raw
    .map((value) => readJson<{ at: number; actor?: string; action: string; detail?: string }>(value))
    .filter((entry): entry is { at: number; actor?: string; action: string; detail?: string } => entry !== null);
}

export async function setWorkspacePlan(
  workspaceId: string,
  tier: WorkspacePlanTier,
  limits?: Partial<WorkspaceLimits>,
): Promise<WorkspaceRecord | null> {
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) return null;
  const plan = planFor(tier);
  if (limits) plan.limits = { ...plan.limits, ...limits };
  workspace.plan = plan;
  await saveWorkspace(workspace);
  return workspace;
}

export async function archiveWorkspace(workspaceId: string): Promise<WorkspaceRecord | null> {
  return updateWorkspace(workspaceId, {
    status: 'archived',
    archivedAt: Date.now(),
  });
}

export async function restoreWorkspace(workspaceId: string): Promise<WorkspaceRecord | null> {
  return updateWorkspace(workspaceId, {
    status: 'active',
    archivedAt: undefined,
  });
}

export function legacyRoleForWorkspace(role: UserRole): WorkspaceRole {
  if (role === 'owner') return 'owner';
  if (role === 'admin') return 'admin';
  return 'member';
}

