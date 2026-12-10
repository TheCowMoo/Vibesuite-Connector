import type { FastifyInstance } from 'fastify';
import { requireRole } from '../middleware/requireAuth';
import { env } from '../../config/env';
import { seal } from '../../lib/crypto';
import { DEFAULT_ATTENDANCE_AI, hasGhlCredentials } from '../../domain/attendanceActions';
import {
  parseAttendanceActionSettings,
  type AttendanceActionSettingsInput,
} from '../../domain/attendanceActionSettings';
import { parseResultWebhooks } from '../../domain/resultWebhooks';
import type { AttendanceActionSnapshot } from '../../domain/connection';
import { getConnection } from '../../domain/connectionStore';
import { listSessions } from '../../domain/sessionStore';
import {
  publicCallSetup,
  type CallSetupMethod,
  type StoredCallSetup,
} from '../../domain/callSetup';
import {
  deleteCallSetup,
  getCallSetup,
  listCallSetups,
  newCallSetupId,
  saveCallSetup,
} from '../../domain/callSetupStore';

type CallSetupBody = AttendanceActionSettingsInput & {
  name?: unknown;
  method?: unknown;
  ghlLocationId?: unknown;
  /** Blank keeps the stored token. */
  ghlApiToken?: unknown;
  /** Keep using a converted account's Vibesuite login; null switches to the setup's own token. */
  credentialsConnectionId?: unknown;
  resultWebhooks?: unknown;
};

type Parsed =
  | { ok: true; setup: StoredCallSetup }
  | { ok: false; error: string; details?: unknown };

const EMPTY_ACTIONS: AttendanceActionSnapshot = {
  deliveryMode: 'both',
  workflows: [],
  workflowRules: [],
  aiWorkflow: DEFAULT_ATTENDANCE_AI,
  rules: [],
  updatedAt: 0,
};

/**
 * Validate a create/update body against the stored setup (if any). Fields the body leaves out keep
 * their stored values, so a rename does not need the whole setup resent.
 */
async function parseSetup(body: CallSetupBody, existing: StoredCallSetup | null): Promise<Parsed> {
  const now = Date.now();
  const name = body.name === undefined ? existing?.name ?? '' : typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return { ok: false, error: 'give the setup a name' };
  if (name.length > 120) return { ok: false, error: 'the name is too long (120 characters at most)' };

  const method = (body.method === undefined ? existing?.method ?? 'api' : body.method) as CallSetupMethod;
  if (method !== 'api' && method !== 'webhook') return { ok: false, error: 'method must be api or webhook' };

  const actionsParsed = parseAttendanceActionSettings(body, existing?.actions ?? EMPTY_ACTIONS);
  if (!actionsParsed.ok) return { ok: false, error: actionsParsed.error, details: actionsParsed.details };
  const a = actionsParsed.value;
  const previousToken = existing?.actions.rosterTokenSealed;
  const rosterTokenSealed = a.rosterToken
    ? seal(a.rosterToken, env.CREDENTIALS_ENCRYPTION_KEY)
    : a.clearRosterToken
      ? undefined
      : previousToken;
  const actions: AttendanceActionSnapshot = {
    // Webhook setups have no Vibesuite login, so tags can only go out through webhooks.
    deliveryMode: method === 'webhook' ? 'webhook' : a.deliveryMode,
    ...(a.tags ? { tags: a.tags } : {}),
    ...(a.customFieldId ? { customFieldId: a.customFieldId } : {}),
    workflows: a.workflows,
    workflowRules: a.workflowRules,
    aiWorkflow: a.aiWorkflow,
    rules: a.rules,
    ...(a.roster ? { roster: a.roster } : {}),
    ...(rosterTokenSealed ? { rosterTokenSealed } : {}),
    updatedAt: now,
  };

  let resultWebhooks = existing?.resultWebhooks;
  if (body.resultWebhooks !== undefined) {
    if (body.resultWebhooks === null) {
      resultWebhooks = undefined;
    } else {
      const parsed = parseResultWebhooks(body.resultWebhooks);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      resultWebhooks = parsed.value;
    }
  }

  let ghlLocationId = existing?.ghlLocationId;
  if (body.ghlLocationId !== undefined) {
    ghlLocationId = typeof body.ghlLocationId === 'string' ? body.ghlLocationId.trim() || undefined : undefined;
  }
  let ghlApiToken = existing?.ghlApiToken;
  if (typeof body.ghlApiToken === 'string' && body.ghlApiToken.trim()) ghlApiToken = body.ghlApiToken.trim();
  let credentialsConnectionId = existing?.credentialsConnectionId;
  if (body.credentialsConnectionId !== undefined) {
    credentialsConnectionId = typeof body.credentialsConnectionId === 'string' && body.credentialsConnectionId.trim()
      ? body.credentialsConnectionId.trim()
      : undefined;
  }

  if (method === 'api') {
    if (credentialsConnectionId) {
      const login = await getConnection(credentialsConnectionId);
      if (!login || !hasGhlCredentials(login)) {
        return { ok: false, error: 'that Google account no longer has a Vibesuite login; enter a Location ID and private token instead' };
      }
    } else {
      if (!ghlLocationId) return { ok: false, error: 'enter the Vibesuite Location ID' };
      if (!ghlApiToken) return { ok: false, error: 'enter the Vibesuite private integration token' };
    }
  } else if (!resultWebhooks && !actions.roster && !actions.rules.length) {
    return { ok: false, error: 'add at least one webhook URL' };
  }

  return {
    ok: true,
    setup: {
      id: existing?.id ?? newCallSetupId(),
      ...(existing?.workspaceId ? { workspaceId: existing.workspaceId } : {}),
      name,
      method,
      ...(method === 'api' && ghlLocationId ? { ghlLocationId } : {}),
      ...(method === 'api' && credentialsConnectionId ? { credentialsConnectionId } : {}),
      ...(method === 'api' && ghlApiToken ? { ghlApiToken } : {}),
      ...(resultWebhooks ? { resultWebhooks } : {}),
      actions,
      ...(existing?.convertedFromConnectionId ? { convertedFromConnectionId: existing.convertedFromConnectionId } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    },
  };
}

export async function callSetupRoutes(app: FastifyInstance): Promise<void> {
  const adminGuard = { preHandler: requireRole('owner', 'admin') };

  /** Setups plus how many calls use each, so the panel can warn before a delete. */
  app.get('/api/call-setups', async () => {
    const [setups, sessions] = await Promise.all([listCallSetups(), listSessions()]);
    const usage: Record<string, number> = {};
    for (const s of sessions) {
      if (s.attendanceActionSetupId) usage[s.attendanceActionSetupId] = (usage[s.attendanceActionSetupId] ?? 0) + 1;
    }
    return { setups: setups.map(publicCallSetup), usage };
  });

  app.post('/api/call-setups', adminGuard, async (req, reply) => {
    const parsed = await parseSetup((req.body || {}) as CallSetupBody, null);
    if (!parsed.ok) {
      reply.code(400).send({ error: parsed.error, details: parsed.details });
      return;
    }
    await saveCallSetup(parsed.setup);
    reply.code(201).send({ setup: publicCallSetup(parsed.setup) });
  });

  app.patch('/api/call-setups/:id', adminGuard, async (req, reply) => {
    const existing = await getCallSetup((req.params as { id: string }).id);
    if (!existing) {
      reply.code(404).send({ error: 'not found' });
      return;
    }
    const parsed = await parseSetup((req.body || {}) as CallSetupBody, existing);
    if (!parsed.ok) {
      reply.code(400).send({ error: parsed.error, details: parsed.details });
      return;
    }
    await saveCallSetup(parsed.setup);
    return { setup: publicCallSetup(parsed.setup) };
  });

  /** Refused while calls use the setup: their actions would silently stop running. */
  app.delete('/api/call-setups/:id', adminGuard, async (req, reply) => {
    const setup = await getCallSetup((req.params as { id: string }).id);
    if (!setup) {
      reply.code(404).send({ error: 'not found' });
      return;
    }
    const inUse = (await listSessions()).filter((s) => s.attendanceActionSetupId === setup.id).length;
    if (inUse) {
      reply.code(409).send({
        error: `${inUse} call${inUse === 1 ? ' uses' : 's use'} this setup. Choose another setup for ${inUse === 1 ? 'it' : 'them'} first.`,
      });
      return;
    }
    await deleteCallSetup(setup);
    return { ok: true };
  });
}
