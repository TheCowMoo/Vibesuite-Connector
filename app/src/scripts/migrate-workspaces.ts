/**
 * One-off migration from the single-workspace installation to the Default workspace.
 *
 * Idempotent: safe to run more than once. Existing record keys stay in place; this adds their
 * workspace id, seeds the scoped indexes and leaves the old index/settings keys for rollback.
 *
 *   npm run migrate:workspaces
 *   npm run migrate:workspaces -- --dry-run
 */
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { listUsers } from '../domain/authStore';
import { ensureUserWorkspace, ensureDefaultWorkspace } from '../domain/workspaceStore';
import { DEFAULT_WORKSPACE_ID } from '../domain/workspace';
import { listAllConnections, saveConnection } from '../domain/connectionStore';
import { listAllCampaigns, saveCampaign } from '../domain/campaignStore';
import { listSessions, saveSession } from '../domain/sessionStore';
import { listInvites, saveInvite } from '../domain/inviteStore';
import { listScheduledInvites, saveScheduledInvite } from '../domain/scheduledInviteStore';
import { listZoomAccounts, saveZoomAccount } from '../domain/zoomStore';

const DRY_RUN = process.argv.includes('--dry-run');

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function copyIndex(source: string, destination: string): Promise<number> {
  const ids = await redis.smembers(source);
  if (ids.length) await redis.sadd(destination, ...ids);
  return ids.length;
}

async function copySetting(source: string, destination: string): Promise<boolean> {
  if (await redis.exists(destination)) return false;
  const raw = await redis.get(source);
  if (!raw) return false;
  await redis.set(destination, raw);
  return true;
}

async function migrateLists(): Promise<number> {
  const ids = await redis.smembers(REDIS_KEYS.listsIndex());
  for (const id of ids) {
    const rec = parse<{ id: string; workspaceId?: string }>(await redis.get(REDIS_KEYS.list(id)));
    if (!rec) continue;
    if (!rec.workspaceId) {
      rec.workspaceId = DEFAULT_WORKSPACE_ID;
      await redis.set(REDIS_KEYS.list(id), JSON.stringify(rec));
    }
    await redis.sadd(REDIS_KEYS.workspaceLists(DEFAULT_WORKSPACE_ID), id);
  }
  return ids.length;
}

async function migrateKnowledge(): Promise<number> {
  const ids = await redis.smembers(REDIS_KEYS.knowledgeIndex());
  for (const id of ids) {
    const doc = parse<{ id: string; workspaceId?: string; content: string }>(
      await redis.get(REDIS_KEYS.knowledgeDoc(id)),
    );
    if (!doc) continue;
    if (!doc.workspaceId) {
      doc.workspaceId = DEFAULT_WORKSPACE_ID;
      await redis.set(REDIS_KEYS.knowledgeDoc(id), JSON.stringify(doc));
    }
    await redis.sadd(REDIS_KEYS.workspaceKnowledgeIndex(DEFAULT_WORKSPACE_ID), id);
  }
  return ids.length;
}

async function main(): Promise<void> {
  const users = await listUsers();
  const connections = await listAllConnections();
  const campaigns = await listAllCampaigns();
  const sessions = await listSessions();
  const invites = await listInvites();
  const schedules = await listScheduledInvites();
  const zoomAccounts = await listZoomAccounts();
  const listIds = await redis.smembers(REDIS_KEYS.listsIndex());
  const knowledgeIds = await redis.smembers(REDIS_KEYS.knowledgeIndex());
  const sourceIndexes = {
    connections: await redis.scard(REDIS_KEYS.connectionsIndex()),
    lists: listIds.length,
    campaigns: await redis.scard(REDIS_KEYS.campaignsIndex()),
    sessions: await redis.scard(REDIS_KEYS.sessionsIndex()),
    invites: await redis.scard(REDIS_KEYS.invitesIndex()),
    schedules: await redis.scard(REDIS_KEYS.inviteSchedulesIndex()),
    knowledge: knowledgeIds.length,
    zoom: await redis.scard(REDIS_KEYS.zoomAccountsIndex()),
  };
  const settingsPresent = {
    ai: await redis.exists(REDIS_KEYS.aiSettings()),
    video: await redis.exists(REDIS_KEYS.videoSettings()),
    team: await redis.exists(REDIS_KEYS.teamSettings()),
    systemEmail: await redis.exists(REDIS_KEYS.systemEmailSettings()),
    advisor: await redis.exists(REDIS_KEYS.advisorAnalysis()),
    copyPatterns: await redis.exists(REDIS_KEYS.copyPatterns()),
  };

  if (DRY_RUN) {
    console.log('[workspaces] Dry run — nothing written', {
      users: users.length,
      connections: connections.length,
      lists: listIds.length,
      campaigns: campaigns.length,
      sessions: sessions.length,
      invites: invites.length,
      schedules: schedules.length,
      knowledge: knowledgeIds.length,
      zoom: zoomAccounts.length,
      sourceIndexes,
      settingsPresent,
      targetWorkspace: DEFAULT_WORKSPACE_ID,
    });
    await redis.quit();
    return;
  }

  const owner = users.find((user) => user.role === 'owner');
  const workspace = await ensureDefaultWorkspace(owner?.id);
  console.log(`[workspaces] Default workspace: ${workspace.id} (${workspace.name})`);

  let memberships = 0;
  for (const user of users) {
    const membership = await ensureUserWorkspace(user);
    if (membership) memberships += 1;
  }
  console.log(`[workspaces] Memberships ready: ${memberships}/${users.length}`);


  for (const conn of connections) {
    if (!conn.workspaceId) {
      conn.workspaceId = DEFAULT_WORKSPACE_ID;
      await saveConnection(conn);
    }
  }

  for (const camp of campaigns) {
    if (!camp.workspaceId) {
      camp.workspaceId = DEFAULT_WORKSPACE_ID;
      await saveCampaign(camp);
    }
  }

  for (const session of sessions) {
    if (!session.workspaceId) {
      session.workspaceId = DEFAULT_WORKSPACE_ID;
      await saveSession(session);
    }
  }

  for (const invite of invites) {
    if (!invite.workspaceId) {
      invite.workspaceId = DEFAULT_WORKSPACE_ID;
      await saveInvite(invite);
    }
  }

  for (const schedule of schedules) {
    if (!schedule.workspaceId) {
      schedule.workspaceId = DEFAULT_WORKSPACE_ID;
      await saveScheduledInvite(schedule);
    }
  }

  for (const account of zoomAccounts) {
    if (!account.workspaceId) {
      account.workspaceId = DEFAULT_WORKSPACE_ID;
      await saveZoomAccount(account);
    }
  }

  const lists = await migrateLists();
  const knowledge = await migrateKnowledge();
  const indexes = {
    connections: await copyIndex(REDIS_KEYS.connectionsIndex(), REDIS_KEYS.workspaceConnections(DEFAULT_WORKSPACE_ID)),
    lists: await copyIndex(REDIS_KEYS.listsIndex(), REDIS_KEYS.workspaceLists(DEFAULT_WORKSPACE_ID)),
    campaigns: await copyIndex(REDIS_KEYS.campaignsIndex(), REDIS_KEYS.workspaceCampaigns(DEFAULT_WORKSPACE_ID)),
    sessions: await copyIndex(REDIS_KEYS.sessionsIndex(), REDIS_KEYS.workspaceSessions(DEFAULT_WORKSPACE_ID)),
    invites: await copyIndex(REDIS_KEYS.invitesIndex(), REDIS_KEYS.workspaceInvites(DEFAULT_WORKSPACE_ID)),
    schedules: await copyIndex(
      REDIS_KEYS.inviteSchedulesIndex(),
      REDIS_KEYS.workspaceInviteSchedules(DEFAULT_WORKSPACE_ID),
    ),
    knowledge: await copyIndex(
      REDIS_KEYS.knowledgeIndex(),
      REDIS_KEYS.workspaceKnowledgeIndex(DEFAULT_WORKSPACE_ID),
    ),
    zoom: await copyIndex(REDIS_KEYS.zoomAccountsIndex(), REDIS_KEYS.workspaceZoomAccounts(DEFAULT_WORKSPACE_ID)),
    domainHealth: await copyIndex(
      REDIS_KEYS.domainHealthIndex(),
      REDIS_KEYS.workspaceDomainHealthIndex(DEFAULT_WORKSPACE_ID),
    ),
  };

  const settings = {
    ai: await copySetting(REDIS_KEYS.aiSettings(), REDIS_KEYS.workspaceAiSettings(DEFAULT_WORKSPACE_ID)),
    video: await copySetting(REDIS_KEYS.videoSettings(), REDIS_KEYS.workspaceVideoSettings(DEFAULT_WORKSPACE_ID)),
    team: await copySetting(REDIS_KEYS.teamSettings(), REDIS_KEYS.workspaceTeamSettings(DEFAULT_WORKSPACE_ID)),
    systemEmail: await copySetting(
      REDIS_KEYS.systemEmailSettings(),
      REDIS_KEYS.workspaceSystemEmailSettings(DEFAULT_WORKSPACE_ID),
    ),
    advisor: await copySetting(
      REDIS_KEYS.advisorAnalysis(),
      REDIS_KEYS.workspaceAdvisorAnalysis(DEFAULT_WORKSPACE_ID),
    ),
    copyPatterns: await copySetting(
      REDIS_KEYS.copyPatterns(),
      REDIS_KEYS.workspaceCopyPatterns(DEFAULT_WORKSPACE_ID),
    ),
  };

  console.log('[workspaces] Migrated', {
    connections: connections.length,
    lists,
    campaigns: campaigns.length,
    sessions: sessions.length,
    invites: invites.length,
    schedules: schedules.length,
    knowledge,
    zoom: zoomAccounts.length,
    indexes,
    settings,
  });
  await redis.quit();
}

main().catch((err) => {
  console.error('[workspaces] migration failed', err);
  process.exitCode = 1;
});

