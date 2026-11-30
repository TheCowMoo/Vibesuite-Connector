import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { DEFAULT_WORKSPACE_ID } from './workspace';
import { runInWorkspace } from './workspaceContext';
import {
  deleteInvite as deleteTeamInvite,
  getUser,
  listInvites as listTeamInvites,
} from './authStore';
import { listConnections, publicConnection } from './connectionStore';
import { getList, listLists } from './listStore';
import { listCampaigns } from './campaignStore';
import { listSessions, publicSession } from './sessionStore';
import { listInvites } from './inviteStore';
import { deleteSignupsForWorkspace, listSignupsForWorkspace } from './signupStore';
import { listScheduledInvites } from './scheduledInviteStore';
import { listZoomAccounts } from './zoomStore';
import { getAllKnowledge } from './knowledgeStore';
import {
  getWorkspace,
  getWorkspaceUsage,
  listWorkspaceAudit,
  listWorkspaceMembers,
} from './workspaceStore';

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function idsInWorkspace(
  globalIndex: string,
  recordKey: (id: string) => string,
  scopedIndex: string,
  workspaceId: string,
): Promise<string[]> {
  const ids = new Set<string>(await redis.smembers(scopedIndex));
  if (workspaceId === DEFAULT_WORKSPACE_ID) {
    for (const id of await redis.smembers(globalIndex)) {
      const rec = parse<{ workspaceId?: string }>(await redis.get(recordKey(id)));
      if (!rec || (rec.workspaceId || DEFAULT_WORKSPACE_ID) === workspaceId) ids.add(id);
    }
  }
  return Array.from(ids);
}

async function scanKeys(pattern: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor = '0';
  do {
    const [next, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
    cursor = next;
    keys.push(...batch);
  } while (cursor !== '0');
  return keys;
}

async function deletePattern(pattern: string): Promise<number> {
  const keys = await scanKeys(pattern);
  if (!keys.length) return 0;
  for (let i = 0; i < keys.length; i += 200) {
    await redis.del(...keys.slice(i, i + 200));
  }
  return keys.length;
}

export interface WorkspaceExport {
  exportVersion: number;
  exportedAt: string;
  workspace: unknown;
  members: unknown[];
  connections: unknown[];
  lists: unknown[];
  campaigns: unknown[];
  sessions: unknown[];
  invites: unknown[];
  signups: unknown[];
  scheduledInvites: unknown[];
  knowledge: unknown[];
  zoomAccounts: unknown[];
  usage: unknown;
  audit: unknown[];
}

/**
 * Client-ready data export. Runs inside the target workspace so every scoped store returns only
 * that workspace's records. Credentials, OAuth tokens and invite links are deliberately excluded.
 */
export async function exportWorkspaceData(workspaceId: string): Promise<WorkspaceExport | null> {
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) return null;

  return runInWorkspace({ workspaceId, role: 'owner' }, async () => {
    const [members, connections, lists, campaigns, sessions, invites, signups, schedules, knowledge, zoomAccounts, usage, audit] =
      await Promise.all([
        listWorkspaceMembers(workspaceId),
        listConnections(),
        listLists(),
        listCampaigns(),
        listSessions(),
        listInvites(),
        listSignupsForWorkspace(workspaceId),
        listScheduledInvites(),
        getAllKnowledge(),
        listZoomAccounts(),
        getWorkspaceUsage(workspaceId),
        listWorkspaceAudit(workspaceId, 200),
      ]);

    const memberRows = await Promise.all(
      members.map(async (member) => {
        const user = await getUser(member.userId);
        return {
          userId: member.userId,
          name: user?.name ?? null,
          email: user?.email ?? null,
          role: member.role,
          status: member.status,
          joinedAt: member.joinedAt,
        };
      }),
    );

    const listRows = await Promise.all(
      lists.map(async (summary) => {
        const full = await getList(summary.id);
        return full
          ? {
              id: full.id,
              name: full.name,
              criteria: full.criteria,
              content: full.content,
              result: full.result ?? null,
              rowCount: full.rowCount ?? null,
              createdAt: full.createdAt,
              updatedAt: full.updatedAt,
            }
          : null;
      }),
    );

    return {
      exportVersion: 1,
      exportedAt: new Date().toISOString(),
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        status: workspace.status,
        branding: workspace.branding,
        plan: workspace.plan,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      },
      members: memberRows,
      connections: connections.map((conn) => publicConnection(conn)),
      lists: listRows.filter((row) => row !== null),
      campaigns: campaigns.map((campaign) => ({ ...campaign })),
      sessions: sessions.map((session) => publicSession(session)),
      invites: invites.map((invite) => ({
        id: invite.id,
        listId: invite.listId,
        listName: invite.listName,
        segments: invite.segments,
        summary: invite.summary,
        start: invite.start,
        end: invite.end,
        timeZone: invite.timeZone,
        recipientCount: invite.recipientCount,
        status: invite.status,
        error: invite.error,
        senders: invite.senders,
        createdAt: invite.createdAt,
      })),
      signups: signups.map((signup) => ({
        id: signup.id,
        email: signup.email,
        name: signup.name ?? null,
        role: signup.role,
        status: signup.status,
        metadata: signup.metadata ?? null,
        createdAt: signup.createdAt,
        expiresAt: signup.expiresAt,
        acceptedAt: signup.acceptedAt ?? null,
        revokedAt: signup.revokedAt ?? null,
        revokedReason: signup.revokedReason ?? null,
      })),
      scheduledInvites: schedules.map((schedule) => ({
        id: schedule.id,
        listId: schedule.listId,
        listName: schedule.listName,
        status: schedule.status,
        remaining: schedule.remaining.length,
        rounds: schedule.rounds,
        nextAt: schedule.nextAt,
        stopAt: schedule.stopAt,
        createdAt: schedule.createdAt,
        updatedAt: schedule.updatedAt,
      })),
      knowledge: knowledge.map((doc) => ({
        id: doc.id,
        name: doc.name,
        content: doc.content,
        createdAt: doc.createdAt,
      })),
      zoomAccounts: zoomAccounts.map((account) => ({
        userId: account.userId,
        email: account.email,
        displayName: account.displayName,
        connectedAt: account.connectedAt,
      })),
      usage,
      audit,
    };
  });
}


export interface WorkspacePurgeReport {
  workspaceId: string;
  keysDeleted: number;
  records: Record<string, number>;
}

/**
 * Hard-purge an archived workspace. Record ids are read from the scoped indexes (plus legacy
 * records without a workspace id for Default), then every derived key is removed. Credentials are
 * included, which is why the route requires the workspace to be archived and the name re-typed.
 */
export async function purgeWorkspaceData(workspaceId: string): Promise<WorkspacePurgeReport> {
  const connectionIds = await idsInWorkspace(
    REDIS_KEYS.connectionsIndex(),
    REDIS_KEYS.connection,
    REDIS_KEYS.workspaceConnections(workspaceId),
    workspaceId,
  );
  const listIds = await idsInWorkspace(
    REDIS_KEYS.listsIndex(),
    REDIS_KEYS.list,
    REDIS_KEYS.workspaceLists(workspaceId),
    workspaceId,
  );
  const campaignIds = await idsInWorkspace(
    REDIS_KEYS.campaignsIndex(),
    REDIS_KEYS.campaign,
    REDIS_KEYS.workspaceCampaigns(workspaceId),
    workspaceId,
  );
  const sessionIds = await idsInWorkspace(
    REDIS_KEYS.sessionsIndex(),
    REDIS_KEYS.session,
    REDIS_KEYS.workspaceSessions(workspaceId),
    workspaceId,
  );
  const inviteIds = await idsInWorkspace(
    REDIS_KEYS.invitesIndex(),
    REDIS_KEYS.invite,
    REDIS_KEYS.workspaceInvites(workspaceId),
    workspaceId,
  );
  const scheduleIds = await idsInWorkspace(
    REDIS_KEYS.inviteSchedulesIndex(),
    REDIS_KEYS.inviteSchedule,
    REDIS_KEYS.workspaceInviteSchedules(workspaceId),
    workspaceId,
  );
  const knowledgeIds = await idsInWorkspace(
    REDIS_KEYS.knowledgeIndex(),
    REDIS_KEYS.knowledgeDoc,
    REDIS_KEYS.workspaceKnowledgeIndex(workspaceId),
    workspaceId,
  );
  const zoomUserIds = await idsInWorkspace(
    REDIS_KEYS.zoomAccountsIndex(),
    REDIS_KEYS.zoomAccount,
    REDIS_KEYS.workspaceZoomAccounts(workspaceId),
    workspaceId,
  );

  const members = await listWorkspaceMembers(workspaceId);
  const teamInvites = (await listTeamInvites()).filter(
    (invite) => (invite.workspaceId || DEFAULT_WORKSPACE_ID) === workspaceId,
  );
  for (const invite of teamInvites) await deleteTeamInvite(invite.id);
  const signupCount = await deleteSignupsForWorkspace(workspaceId);
  let keysDeleted = 0;

  // Records first, then their indexes. Deleting an index first would lose the ids on a retry.
  for (const id of connectionIds) {
    keysDeleted += await deletePattern(`conn:${id}:*`);
    keysDeleted += await deletePattern(`campaign:test-event:${id}:*`);
  }
  for (const id of listIds) {
    keysDeleted += await deletePattern(`list:${id}`);
    keysDeleted += await deletePattern(`list:${id}:*`);
  }
  for (const id of campaignIds) {
    keysDeleted += await deletePattern(`campaign:${id}`);
    keysDeleted += await deletePattern(`campaign:${id}:*`);
  }
  for (const id of sessionIds) {
    keysDeleted += await deletePattern(`session:${id}`);
    keysDeleted += await deletePattern(`session:${id}:*`);
  }
  for (const id of inviteIds) {
    keysDeleted += await deletePattern(`invite:${id}`);
  }
  for (const id of scheduleIds) {
    keysDeleted += await deletePattern(`invite:schedule:${id}`);
  }
  for (const id of knowledgeIds) {
    keysDeleted += await deletePattern(`knowledge:doc:${id}`);
  }
  for (const userId of zoomUserIds) {
    keysDeleted += await deletePattern(`zoom:account:${userId}`);
    keysDeleted += await deletePattern(`zoom:account:${userId}:tokens`);
  }

  // The legacy Default workspace may still have pre-migration global settings and caches.
  if (workspaceId === DEFAULT_WORKSPACE_ID) {
    const legacyKeys = [
      REDIS_KEYS.aiSettings(),
      REDIS_KEYS.videoSettings(),
      REDIS_KEYS.teamSettings(),
      REDIS_KEYS.systemEmailSettings(),
      REDIS_KEYS.advisorAnalysis(),
      REDIS_KEYS.advisorApplyLog(),
      REDIS_KEYS.copyPatterns(),
      REDIS_KEYS.knowledgeIndex(),
      REDIS_KEYS.domainHealthIndex(),
    ];
    keysDeleted += await redis.del(...legacyKeys);
    keysDeleted += await deletePattern('email:verify:*');
  }

  // Scoped settings, indexes, memberships, audit, usage, verification caches and uploads.
  keysDeleted += await deletePattern(`workspace:${workspaceId}`);
  keysDeleted += await deletePattern(`workspace:${workspaceId}:*`);

  const globals = redis.multi();
  if (connectionIds.length) globals.srem(REDIS_KEYS.connectionsIndex(), ...connectionIds);
  if (listIds.length) {
    globals.srem(REDIS_KEYS.listsIndex(), ...listIds);
    globals.hdel(REDIS_KEYS.listsSummary(), ...listIds);
  }
  if (campaignIds.length) globals.srem(REDIS_KEYS.campaignsIndex(), ...campaignIds);
  if (sessionIds.length) globals.srem(REDIS_KEYS.sessionsIndex(), ...sessionIds);
  if (inviteIds.length) globals.srem(REDIS_KEYS.invitesIndex(), ...inviteIds);
  if (scheduleIds.length) globals.srem(REDIS_KEYS.inviteSchedulesIndex(), ...scheduleIds);
  if (knowledgeIds.length) globals.srem(REDIS_KEYS.knowledgeIndex(), ...knowledgeIds);
  if (zoomUserIds.length) globals.srem(REDIS_KEYS.zoomAccountsIndex(), ...zoomUserIds);
  globals.srem(REDIS_KEYS.workspacesIndex(), workspaceId);
  for (const member of members) globals.srem(REDIS_KEYS.userWorkspaces(member.userId), workspaceId);
  await globals.exec();

  // Google watch channels are indexed by channel id, not connection id.
  const watchKeys = await scanKeys('watch:byChannel:*');
  for (const key of watchKeys) {
    const connectionId = await redis.get(key);
    if (connectionId && connectionIds.includes(connectionId)) await redis.del(key);
  }

  return {
    workspaceId,
    keysDeleted,
    records: {
      connections: connectionIds.length,
      lists: listIds.length,
      campaigns: campaignIds.length,
      sessions: sessionIds.length,
      invites: inviteIds.length,
      scheduledInvites: scheduleIds.length,
      knowledge: knowledgeIds.length,
      zoomAccounts: zoomUserIds.length,
      members: members.length,
      teamInvites: teamInvites.length,
      signups: signupCount,
    },
  };
}

