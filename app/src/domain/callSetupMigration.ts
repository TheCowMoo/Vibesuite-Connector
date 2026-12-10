import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { logger } from '../lib/logger';
import { hasGhlCredentials, snapshotAttendanceActions } from './attendanceActions';
import { hasAttendanceTemplate, type StoredCallSetup } from './callSetup';
import { listAllCallSetups, newCallSetupId, saveCallSetup } from './callSetupStore';
import { listAllConnections } from './connectionStore';
import type { SessionRecord } from './sessionStore';
import { DEFAULT_WORKSPACE_ID } from './workspace';

export interface ConversionResult {
  skipped: boolean;
  setupsCreated: number;
  callsLinked: number;
}

/** Every stored call, in every workspace (no request context is active at startup). */
async function readAllSessions(): Promise<SessionRecord[]> {
  const ids = await redis.smembers(REDIS_KEYS.sessionsIndex());
  const raws = await Promise.all(ids.map((id) => redis.get(REDIS_KEYS.session(id))));
  const out: SessionRecord[] = [];
  for (const raw of raws) {
    if (!raw) continue;
    try {
      out.push(JSON.parse(raw) as SessionRecord);
    } catch {
      /* a corrupt record is left alone */
    }
  }
  return out;
}

/**
 * One-time conversion of the after-call templates that used to live on Google accounts.
 *
 * Each account with an after-call template, or one that calls relied on for their Vibesuite
 * login, becomes a setup with the same actions and credentials: a private token is copied, an
 * OAuth login is borrowed by reference (it cannot be copied), and an account without a Vibesuite
 * login becomes a webhook setup. Calls that used the account are then pointed at its setup and
 * keep their own copy of the actions exactly as it was. Safe to run again: a marker stops repeats,
 * and accounts that already have a converted setup are not converted twice.
 */
export async function convertAccountTemplatesToSetups(): Promise<ConversionResult> {
  if (await redis.get(REDIS_KEYS.callSetupsConverted())) {
    return { skipped: true, setupsCreated: 0, callsLinked: 0 };
  }

  const [connections, sessions, existingSetups] = await Promise.all([
    listAllConnections(),
    readAllSessions(),
    listAllCallSetups(),
  ]);

  // Which account each unconverted call relied on for after-call actions.
  const actionAccountOf = (s: SessionRecord): string | undefined =>
    s.attendanceActionSetupId ? undefined : s.attendanceActionConnectionId || s.connectionId;
  const reliedOn = new Set(sessions.map(actionAccountOf).filter((id): id is string => !!id));

  const setupFor = new Map<string, string>();
  for (const setup of existingSetups) {
    if (setup.convertedFromConnectionId) setupFor.set(setup.convertedFromConnectionId, setup.id);
  }

  let setupsCreated = 0;
  for (const conn of connections) {
    if (setupFor.has(conn.id)) continue;
    const hasLogin = hasGhlCredentials(conn);
    if (!hasAttendanceTemplate(conn) && !(hasLogin && reliedOn.has(conn.id))) continue;

    const now = Date.now();
    const actions = snapshotAttendanceActions(conn);
    delete actions.copiedFromConnectionId;
    const oauth = conn.ghlAuthType !== 'api_token';
    const setup: StoredCallSetup = {
      id: newCallSetupId(),
      workspaceId: conn.workspaceId || DEFAULT_WORKSPACE_ID,
      name: conn.name,
      method: hasLogin ? 'api' : 'webhook',
      ...(hasLogin && conn.ghlLocationId ? { ghlLocationId: conn.ghlLocationId } : {}),
      ...(hasLogin && oauth ? { credentialsConnectionId: conn.id } : {}),
      ...(hasLogin && !oauth && conn.ghlApiToken ? { ghlApiToken: conn.ghlApiToken } : {}),
      actions: hasLogin ? actions : { ...actions, deliveryMode: 'webhook' },
      convertedFromConnectionId: conn.id,
      createdAt: now,
      updatedAt: now,
    };
    await saveCallSetup(setup);
    setupFor.set(conn.id, setup.id);
    setupsCreated += 1;
  }

  let callsLinked = 0;
  for (const session of sessions) {
    const accountId = actionAccountOf(session);
    const setupId = accountId ? setupFor.get(accountId) : undefined;
    if (!setupId) continue;
    session.attendanceActionSetupId = setupId;
    // The call keeps its own copy. A call that never had one followed the account's live template,
    // which is now the setup's; giving it nothing here keeps it following the setup the same way.
    await redis.set(REDIS_KEYS.session(session.id), JSON.stringify(session));
    callsLinked += 1;
  }

  await redis.set(REDIS_KEYS.callSetupsConverted(), String(Date.now()));
  logger.info({ setupsCreated, callsLinked }, 'after-call templates converted to setups');
  return { skipped: false, setupsCreated, callsLinked };
}
