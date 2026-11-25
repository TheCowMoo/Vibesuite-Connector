import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { seal, open } from '../lib/crypto';
import type { Connection, ConnectionSecrets, StoredConnection } from './connection';
import { currentWorkspaceId, recordVisible, workspaceForWrite } from './workspaceContext';

function toMeta(conn: StoredConnection): Connection {
  return {
    id: conn.id,
    workspaceId: conn.workspaceId,
    name: conn.name,
    status: conn.status,
    googleCalendarId: conn.googleCalendarId,
    googleAuthType: conn.googleAuthType,
    googleServiceAccountEmail: conn.googleServiceAccountEmail,
    googleSubject: conn.googleSubject,
    ghlAuthType: conn.ghlAuthType,
    ghlLocationId: conn.ghlLocationId,
    webhookUrls: conn.webhookUrls,
    ghlDeliveryMode: conn.ghlDeliveryMode,
    rules: conn.rules,
    attendanceDeliveryMode: conn.attendanceDeliveryMode,
    attendanceRules: conn.attendanceRules,
    attendanceTags: conn.attendanceTags,
    attendanceCustomFieldId: conn.attendanceCustomFieldId,
    attendanceWorkflows: conn.attendanceWorkflows,
    attendanceWorkflowRules: conn.attendanceWorkflowRules,
    attendanceAiWorkflow: conn.attendanceAiWorkflow,
    attendanceRoster: conn.attendanceRoster,
    attendanceRosterTokenSet: !!conn.attendanceRosterToken,
    watchChannelId: conn.watchChannelId,
    watchExpiresAt: conn.watchExpiresAt,
    createdAt: conn.createdAt,
    updatedAt: conn.updatedAt,
  };
}

function toSecrets(conn: StoredConnection): ConnectionSecrets {
  return {
    googleRefreshToken: conn.googleRefreshToken,
    googleServiceAccountKey: conn.googleServiceAccountKey,
    ghlAccessToken: conn.ghlAccessToken,
    ghlRefreshToken: conn.ghlRefreshToken,
    ghlApiToken: conn.ghlApiToken,
    attendanceRosterToken: conn.attendanceRosterToken,
  };
}

/** Strip secrets before exposing a connection over the API/dashboard. */
export function publicConnection(conn: StoredConnection): Connection {
  return toMeta(conn);
}

export async function saveConnection(conn: StoredConnection): Promise<void> {
  conn.workspaceId = conn.workspaceId || workspaceForWrite();
  const meta = toMeta(conn);
  const secrets = toSecrets(conn);
  const encrypted = seal(JSON.stringify(secrets), env.CREDENTIALS_ENCRYPTION_KEY);
  await redis
    .multi()
    .sadd(REDIS_KEYS.connectionsIndex(), conn.id)
    .sadd(REDIS_KEYS.workspaceConnections(conn.workspaceId), conn.id)
    .set(REDIS_KEYS.connection(conn.id), JSON.stringify(meta))
    .set(REDIS_KEYS.connectionSecrets(conn.id), encrypted)
    .exec();
}

async function readStoredConnection(id: string, enforceWorkspace: boolean): Promise<StoredConnection | null> {
  const [metaRaw, secretsRaw] = await Promise.all([
    redis.get(REDIS_KEYS.connection(id)),
    redis.get(REDIS_KEYS.connectionSecrets(id)),
  ]);
  if (!metaRaw) return null;

  const meta = JSON.parse(metaRaw) as Connection;
  if (enforceWorkspace && !recordVisible(meta.workspaceId)) return null;
  let secrets: ConnectionSecrets = {};
  if (secretsRaw) {
    try {
      secrets = JSON.parse(open(secretsRaw, env.CREDENTIALS_ENCRYPTION_KEY)) as ConnectionSecrets;
    } catch {
      secrets = {};
    }
  }
  return { ...meta, ...secrets };
}

export async function getConnection(id: string): Promise<StoredConnection | null> {
  return readStoredConnection(id, true);
}

/** Worker-only: every connection across every workspace, even when a job context is active. */
export async function listAllConnections(): Promise<StoredConnection[]> {
  const ids = await redis.smembers(REDIS_KEYS.connectionsIndex());
  const conns = await Promise.all(ids.map((id) => readStoredConnection(id, false)));
  return conns.filter((c): c is StoredConnection => c !== null);
}

export async function listConnections(): Promise<StoredConnection[]> {
  const workspaceId = currentWorkspaceId();
  const ids = new Set<string>();
  if (workspaceId) {
    const scoped = await redis.smembers(REDIS_KEYS.workspaceConnections(workspaceId));
    for (const id of scoped) ids.add(id);
    // Lazy migration fallback: old connections have no workspaceId and belong to Default.
    if (workspaceId === 'default') {
      for (const id of await redis.smembers(REDIS_KEYS.connectionsIndex())) ids.add(id);
    }
  } else {
    for (const id of await redis.smembers(REDIS_KEYS.connectionsIndex())) ids.add(id);
  }
  const conns = await Promise.all(Array.from(ids).map((id) => getConnection(id)));
  return conns.filter((c): c is StoredConnection => c !== null);
}

export async function getActiveConnections(): Promise<StoredConnection[]> {
  const all = await listAllConnections();
  return all.filter((c) => c.status === 'active');
}

export async function deleteConnection(id: string): Promise<void> {
  const conn = await getConnection(id);
  if (!conn) return;
  const multi = redis
    .multi()
    .srem(REDIS_KEYS.connectionsIndex(), id)
    .del(REDIS_KEYS.connection(id))
    .del(REDIS_KEYS.connectionSecrets(id));
  if (conn.workspaceId) multi.srem(REDIS_KEYS.workspaceConnections(conn.workspaceId), id);
  await multi.exec();
}

export function newConnectionId(): string {
  return randomUUID();
}
