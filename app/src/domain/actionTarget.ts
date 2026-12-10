import type { StoredConnection } from './connection';
import { getConnection } from './connectionStore';
import { getCallSetup } from './callSetupStore';
import { setupAsActionTarget, type StoredCallSetup } from './callSetup';
import type { SessionRecord } from './sessionStore';

export interface ActionTarget {
  /** Credentials and template in connection shape (see `setupAsActionTarget`). */
  conn: StoredConnection;
  /** The setup behind it; absent for calls from before setups that still use an account. */
  setup?: StoredCallSetup;
}

/** A setup's Vibesuite credentials, including an OAuth login borrowed from a converted account. */
export async function targetForSetup(setup: StoredCallSetup): Promise<StoredConnection> {
  const borrowed = setup.method === 'api' && setup.credentialsConnectionId
    ? await getConnection(setup.credentialsConnectionId)
    : null;
  return setupAsActionTarget(setup, borrowed);
}

/**
 * Who runs a call's after-call actions.
 *
 * A call with a setup uses that setup. Calls from before setups that were never converted keep
 * the old behaviour: the explicit action account, or the call's own Google account when the call
 * already has a copy of that account's actions. A new call without a setup has no actions: the
 * Google account that sends invitations no longer decides what happens after the call.
 */
export async function actionTargetForSession(session: SessionRecord): Promise<ActionTarget | null> {
  if (session.attendanceActionSetupId) {
    const setup = await getCallSetup(session.attendanceActionSetupId);
    if (!setup) return null;
    return { conn: await targetForSetup(setup), setup };
  }
  const legacyId = session.attendanceActionConnectionId
    || (session.attendanceActions ? session.connectionId : undefined);
  if (!legacyId) return null;
  const conn = await getConnection(legacyId);
  return conn ? { conn } : null;
}
