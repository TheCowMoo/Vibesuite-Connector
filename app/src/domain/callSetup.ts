import { env } from '../config/env';
import { open } from '../lib/crypto';
import type { AttendanceActionSnapshot, StoredConnection } from './connection';
import { hasGhlCredentials, publicAttendanceActions, type PublicAttendanceActionSnapshot } from './attendanceActions';
import type { AttendanceResultWebhooks } from './sessionStore';

/**
 * An after-call setup: a named set of after-call actions with its own way into Vibesuite.
 *
 * Before setups, after-call actions lived on a Google account and borrowed that account's
 * Vibesuite login. A setup stands on its own:
 *  - `api`: tags, custom field and workflows go through the Vibesuite API, using the setup's own
 *    Location ID and private integration token. Setups converted from an account that signed in to
 *    Vibesuite with OAuth keep using that account's login (`credentialsConnectionId`), because an
 *    OAuth login cannot be copied.
 *  - `webhook`: no Vibesuite credentials at all. Each result (attended, brief visit, no-show,
 *    walk-in) posts to its own URL, typically a Vibesuite inbound-webhook workflow trigger.
 *
 * Every call keeps its own copy of the actions (`SessionRecord.attendanceActions`), taken from the
 * setup when the call picks it. The setup supplies the credentials whenever the call's actions run.
 */
export type CallSetupMethod = 'api' | 'webhook';

export interface CallSetup {
  id: string;
  workspaceId?: string;
  name: string;
  method: CallSetupMethod;
  /** API setups: the Vibesuite location the actions run in. */
  ghlLocationId?: string;
  /** API setups converted from an OAuth account: that account's Vibesuite login is reused. */
  credentialsConnectionId?: string;
  /** Webhook setups (and optionally API ones): one URL per result. */
  resultWebhooks?: AttendanceResultWebhooks;
  /** The template copied onto each call that uses this setup. */
  actions: AttendanceActionSnapshot;
  /** Set on setups created automatically from a Google account's after-call template. */
  convertedFromConnectionId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CallSetupSecrets {
  /** Vibesuite private integration token. Never returned by the API. */
  ghlApiToken?: string;
}

export type StoredCallSetup = CallSetup & CallSetupSecrets;

export type PublicCallSetup = Omit<CallSetup, 'actions'> & {
  actions: PublicAttendanceActionSnapshot;
  ghlApiTokenSet: boolean;
};

export function publicCallSetup(setup: StoredCallSetup): PublicCallSetup {
  const { ghlApiToken, actions, ...rest } = setup;
  return { ...rest, actions: publicAttendanceActions(actions), ghlApiTokenSet: !!ghlApiToken };
}

/** The template a call copies when it picks this setup. */
export function snapshotFromSetup(setup: CallSetup): AttendanceActionSnapshot {
  const actions = JSON.parse(JSON.stringify(setup.actions)) as AttendanceActionSnapshot;
  delete actions.copiedFromConnectionId;
  return { ...actions, copiedFromSetupId: setup.id, updatedAt: Date.now() };
}

/**
 * Present a setup in the shape the after-call code already understands.
 *
 * The attendance worker, workflow router and GHL client all take a `StoredConnection` for its
 * Vibesuite credentials and after-call template. Returning one built from the setup keeps that
 * tested code unchanged. A webhook setup carries no credentials, so `hasGhlCredentials` is false
 * and only the webhook parts run.
 */
export function setupAsActionTarget(
  setup: StoredCallSetup,
  borrowed: StoredConnection | null = null,
): StoredConnection {
  const api = setup.method === 'api';
  const login = api && setup.credentialsConnectionId ? borrowed : null;
  const actions = setup.actions;
  let rosterToken: string | undefined;
  if (actions.rosterTokenSealed) {
    try {
      rosterToken = open(actions.rosterTokenSealed, env.CREDENTIALS_ENCRYPTION_KEY);
    } catch {
      rosterToken = undefined;
    }
  }

  return {
    // The GHL client caches OAuth access tokens by id, so a borrowed login keeps its account's id.
    id: login ? login.id : `setup:${setup.id}`,
    workspaceId: setup.workspaceId,
    name: setup.name,
    status: 'active',
    googleCalendarId: '',
    googleAuthType: 'oauth',
    ghlAuthType: login ? login.ghlAuthType : 'api_token',
    ghlLocationId: api ? (setup.ghlLocationId || login?.ghlLocationId || '') : '',
    ...(api && !login && setup.ghlApiToken ? { ghlApiToken: setup.ghlApiToken } : {}),
    ...(login
      ? {
          ghlApiToken: login.ghlApiToken,
          ghlAccessToken: login.ghlAccessToken,
          ghlRefreshToken: login.ghlRefreshToken,
        }
      : {}),
    attendanceDeliveryMode: actions.deliveryMode,
    attendanceRules: actions.rules,
    attendanceTags: actions.tags,
    attendanceCustomFieldId: actions.customFieldId,
    attendanceWorkflows: actions.workflows,
    attendanceWorkflowRules: actions.workflowRules,
    attendanceAiWorkflow: actions.aiWorkflow,
    attendanceRoster: actions.roster,
    ...(rosterToken ? { attendanceRosterToken: rosterToken } : {}),
    createdAt: setup.createdAt,
    updatedAt: setup.updatedAt,
  };
}

/** Whether a setup can reach the Vibesuite API (tags, custom field, workflows). */
export function setupHasApiAccess(setup: StoredCallSetup, borrowed: StoredConnection | null = null): boolean {
  return hasGhlCredentials(setupAsActionTarget(setup, borrowed));
}

/** True when a Google account has an after-call template worth turning into a setup. */
export function hasAttendanceTemplate(conn: StoredConnection): boolean {
  return !!(
    conn.attendanceDeliveryMode
    || (conn.attendanceTags && Object.values(conn.attendanceTags).some(Boolean))
    || conn.attendanceCustomFieldId
    || conn.attendanceWorkflows?.length
    || conn.attendanceWorkflowRules?.length
    || conn.attendanceAiWorkflow?.enabled
    || conn.attendanceRules?.length
    || conn.attendanceRoster?.url
  );
}
