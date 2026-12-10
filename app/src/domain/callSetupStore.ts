import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { open, seal } from '../lib/crypto';
import type { CallSetup, CallSetupSecrets, StoredCallSetup } from './callSetup';
import { currentWorkspaceId, recordVisible, workspaceForWrite } from './workspaceContext';

export function newCallSetupId(): string {
  return `cs_${randomUUID()}`;
}

/** Same layout as Google accounts: public fields in one key, the token sealed in another. */
export async function saveCallSetup(setup: StoredCallSetup): Promise<void> {
  setup.workspaceId = setup.workspaceId || workspaceForWrite();
  const { ghlApiToken, ...meta } = setup;
  const secrets: CallSetupSecrets = { ghlApiToken };
  await redis
    .multi()
    .sadd(REDIS_KEYS.callSetupsIndex(), setup.id)
    .sadd(REDIS_KEYS.workspaceCallSetups(setup.workspaceId), setup.id)
    .set(REDIS_KEYS.callSetup(setup.id), JSON.stringify(meta))
    .set(REDIS_KEYS.callSetupSecrets(setup.id), seal(JSON.stringify(secrets), env.CREDENTIALS_ENCRYPTION_KEY))
    .exec();
}

async function readCallSetup(id: string, enforceWorkspace: boolean): Promise<StoredCallSetup | null> {
  const [metaRaw, secretsRaw] = await Promise.all([
    redis.get(REDIS_KEYS.callSetup(id)),
    redis.get(REDIS_KEYS.callSetupSecrets(id)),
  ]);
  if (!metaRaw) return null;
  let meta: CallSetup;
  try {
    meta = JSON.parse(metaRaw) as CallSetup;
  } catch {
    return null;
  }
  if (enforceWorkspace && !recordVisible(meta.workspaceId)) return null;
  let secrets: CallSetupSecrets = {};
  if (secretsRaw) {
    try {
      secrets = JSON.parse(open(secretsRaw, env.CREDENTIALS_ENCRYPTION_KEY)) as CallSetupSecrets;
    } catch {
      secrets = {};
    }
  }
  return { ...meta, ...secrets };
}

export async function getCallSetup(id: string): Promise<StoredCallSetup | null> {
  return readCallSetup(id, true);
}

export async function listCallSetups(): Promise<StoredCallSetup[]> {
  const workspaceId = currentWorkspaceId();
  const ids = workspaceId
    ? await redis.smembers(REDIS_KEYS.workspaceCallSetups(workspaceId))
    : await redis.smembers(REDIS_KEYS.callSetupsIndex());
  const setups = await Promise.all(ids.map((id) => readCallSetup(id, true)));
  return setups
    .filter((s): s is StoredCallSetup => s !== null)
    .sort((a, b) => a.name.localeCompare(b.name) || a.createdAt - b.createdAt);
}

/** Worker/migration only: every setup in every workspace. */
export async function listAllCallSetups(): Promise<StoredCallSetup[]> {
  const ids = await redis.smembers(REDIS_KEYS.callSetupsIndex());
  const setups = await Promise.all(ids.map((id) => readCallSetup(id, false)));
  return setups.filter((s): s is StoredCallSetup => s !== null);
}

export async function deleteCallSetup(setup: CallSetup): Promise<void> {
  await redis
    .multi()
    .srem(REDIS_KEYS.callSetupsIndex(), setup.id)
    .srem(REDIS_KEYS.workspaceCallSetups(setup.workspaceId || workspaceForWrite()), setup.id)
    .del(REDIS_KEYS.callSetup(setup.id))
    .del(REDIS_KEYS.callSetupSecrets(setup.id))
    .exec();
}
