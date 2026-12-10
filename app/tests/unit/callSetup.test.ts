import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { seal } from '../../src/lib/crypto';
import { env } from '../../src/config/env';
import type { StoredConnection } from '../../src/domain/connection';
import type { SessionRecord } from '../../src/domain/sessionStore';
import type { StoredCallSetup } from '../../src/domain/callSetup';

/* ---- In-memory Redis and stores for the routes and the conversion ---- */
const mocks = vi.hoisted(() => {
  const strings = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  return {
    strings,
    sets,
    setups: new Map<string, StoredCallSetup>(),
    connections: [] as StoredConnection[],
    sessions: [] as SessionRecord[],
  };
});

vi.mock('../../src/queue/connection', () => ({
  redis: {
    get: async (k: string) => mocks.strings.get(k) ?? null,
    set: async (k: string, v: string) => { mocks.strings.set(k, v); return 'OK'; },
    smembers: async (k: string) => Array.from(mocks.sets.get(k) ?? []),
  },
}));
vi.mock('../../src/domain/callSetupStore', () => ({
  newCallSetupId: () => `cs_${mocks.setups.size + 1}`,
  saveCallSetup: async (s: StoredCallSetup) => { mocks.setups.set(s.id, JSON.parse(JSON.stringify(s))); },
  getCallSetup: async (id: string) => (mocks.setups.has(id) ? JSON.parse(JSON.stringify(mocks.setups.get(id))) : null),
  listCallSetups: async () => Array.from(mocks.setups.values()),
  listAllCallSetups: async () => Array.from(mocks.setups.values()),
  deleteCallSetup: async (s: StoredCallSetup) => { mocks.setups.delete(s.id); },
}));
vi.mock('../../src/domain/connectionStore', () => ({
  listAllConnections: async () => mocks.connections,
  getConnection: async (id: string) => mocks.connections.find((c) => c.id === id) ?? null,
}));
vi.mock('../../src/domain/sessionStore', () => ({
  listSessions: async () => mocks.sessions,
}));

import {
  hasAttendanceTemplate,
  publicCallSetup,
  setupAsActionTarget,
  snapshotFromSetup,
} from '../../src/domain/callSetup';
import { hasGhlCredentials } from '../../src/domain/attendanceActions';
import { callSetupRoutes } from '../../src/api/routes/callSetups';
import { convertAccountTemplatesToSetups } from '../../src/domain/callSetupMigration';

const baseActions = {
  deliveryMode: 'both' as const,
  tags: { attended: 'came' },
  workflows: [{ id: 'w1', workflowId: 'flow-1', name: 'Replay' }],
  workflowRules: [],
  aiWorkflow: { enabled: false, mode: 'preview' as const, confidenceThreshold: 0.7, maxAttendees: 25 },
  rules: [],
  updatedAt: 1,
};

function setupOf(extra: Partial<StoredCallSetup>): StoredCallSetup {
  return { id: 'cs_a', name: 'Follow-up', method: 'api', actions: { ...baseActions }, createdAt: 1, updatedAt: 1, ...extra };
}

const oauthAccount = {
  id: 'conn-oauth',
  name: 'Sarah',
  status: 'active',
  googleCalendarId: 'sarah@example.com',
  googleAuthType: 'oauth',
  ghlAuthType: 'oauth',
  ghlLocationId: 'loc-oauth',
  ghlRefreshToken: 'refresh-1',
  createdAt: 1,
  updatedAt: 1,
} as StoredConnection;

beforeEach(() => {
  mocks.strings.clear();
  mocks.sets.clear();
  mocks.setups.clear();
  mocks.connections = [];
  mocks.sessions = [];
});

describe('after-call setup as an action target', () => {
  it('an API setup carries its own Location ID, token and template', () => {
    const target = setupAsActionTarget(setupOf({
      ghlLocationId: 'loc-1',
      ghlApiToken: 'pit-1',
      actions: { ...baseActions, roster: { url: 'https://example.com/r', shape: 'flat' }, rosterTokenSealed: seal('roster-1', env.CREDENTIALS_ENCRYPTION_KEY) },
    }));
    expect(hasGhlCredentials(target)).toBe(true);
    expect(target).toMatchObject({ id: 'setup:cs_a', ghlAuthType: 'api_token', ghlLocationId: 'loc-1', ghlApiToken: 'pit-1' });
    expect(target.attendanceTags).toEqual({ attended: 'came' });
    expect(target.attendanceWorkflows).toHaveLength(1);
    expect(target.attendanceRosterToken).toBe('roster-1');
  });

  it('a webhook setup has no Vibesuite login, so only webhooks run', () => {
    const target = setupAsActionTarget(setupOf({ method: 'webhook', ghlLocationId: 'loc-1', ghlApiToken: 'pit-1' }));
    expect(hasGhlCredentials(target)).toBe(false);
    expect(target.ghlApiToken).toBeUndefined();
  });

  it('a converted OAuth setup borrows the account login under the account id', () => {
    const target = setupAsActionTarget(setupOf({ credentialsConnectionId: 'conn-oauth' }), oauthAccount);
    expect(hasGhlCredentials(target)).toBe(true);
    expect(target).toMatchObject({ id: 'conn-oauth', ghlAuthType: 'oauth', ghlLocationId: 'loc-oauth', ghlRefreshToken: 'refresh-1' });
  });

  it('a call copy is independent of the setup and remembers where it came from', () => {
    const setup = setupOf({});
    const copy = snapshotFromSetup(setup);
    copy.tags!.attended = 'changed';
    expect(setup.actions.tags!.attended).toBe('came');
    expect(copy.copiedFromSetupId).toBe('cs_a');
  });

  it('never exposes the token', () => {
    const pub = publicCallSetup(setupOf({ ghlApiToken: 'pit-1', actions: { ...baseActions, rosterTokenSealed: 'sealed' } }));
    expect(JSON.stringify(pub)).not.toContain('pit-1');
    expect(JSON.stringify(pub)).not.toContain('sealed');
    expect(pub.ghlApiTokenSet).toBe(true);
    expect(pub.actions.rosterTokenSet).toBe(true);
  });

  it('knows when an account has an after-call template', () => {
    expect(hasAttendanceTemplate({ ...oauthAccount })).toBe(false);
    expect(hasAttendanceTemplate({ ...oauthAccount, attendanceTags: { noShow: 'missed' } })).toBe(true);
    expect(hasAttendanceTemplate({ ...oauthAccount, attendanceRoster: { url: 'https://x.example', shape: 'flat' } })).toBe(true);
  });
});

describe('after-call setup routes', () => {
  async function app() {
    const a = Fastify();
    await a.register(callSetupRoutes);
    return a;
  }

  it('an API setup needs a Location ID and token', async () => {
    const a = await app();
    const r = await a.inject({ method: 'POST', url: '/api/call-setups', payload: { name: 'Open house', method: 'api', ghlLocationId: 'loc-1' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/private integration token/);

    const ok = await a.inject({
      method: 'POST',
      url: '/api/call-setups',
      payload: { name: 'Open house', method: 'api', ghlLocationId: 'loc-1', ghlApiToken: 'pit-1', attendanceTags: { attended: 'visited' } },
    });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().setup).toMatchObject({ name: 'Open house', ghlLocationId: 'loc-1', ghlApiTokenSet: true });
    expect(JSON.stringify(ok.json())).not.toContain('pit-1');
    expect(mocks.setups.get(ok.json().setup.id)!.ghlApiToken).toBe('pit-1');
  });

  it('a webhook setup needs a URL and only sends through webhooks', async () => {
    const a = await app();
    const bad = await a.inject({ method: 'POST', url: '/api/call-setups', payload: { name: 'Hooks', method: 'webhook' } });
    expect(bad.statusCode).toBe(400);

    const ok = await a.inject({
      method: 'POST',
      url: '/api/call-setups',
      payload: { name: 'Hooks', method: 'webhook', attendanceDeliveryMode: 'both', ghlApiToken: 'ignored', resultWebhooks: { attended: 'https://hooks.example.com/a' } },
    });
    expect(ok.statusCode).toBe(201);
    const stored = mocks.setups.get(ok.json().setup.id)!;
    expect(stored.actions.deliveryMode).toBe('webhook');
    expect(stored.ghlApiToken).toBeUndefined();
    expect(stored.resultWebhooks).toEqual({ attended: 'https://hooks.example.com/a' });
  });

  it('a blank token on edit keeps the stored one', async () => {
    mocks.setups.set('cs_a', setupOf({ ghlLocationId: 'loc-1', ghlApiToken: 'pit-1' }));
    const a = await app();
    const r = await a.inject({ method: 'PATCH', url: '/api/call-setups/cs_a', payload: { name: 'Renamed', ghlApiToken: '' } });
    expect(r.statusCode).toBe(200);
    expect(mocks.setups.get('cs_a')).toMatchObject({ name: 'Renamed', ghlApiToken: 'pit-1' });
  });

  it('will not delete a setup that calls still use', async () => {
    mocks.setups.set('cs_a', setupOf({ ghlLocationId: 'loc-1', ghlApiToken: 'pit-1' }));
    mocks.sessions = [{ id: 's1', attendanceActionSetupId: 'cs_a' } as SessionRecord];
    const a = await app();
    const listed = await a.inject({ method: 'GET', url: '/api/call-setups' });
    expect(listed.json().usage).toEqual({ cs_a: 1 });
    const r = await a.inject({ method: 'DELETE', url: '/api/call-setups/cs_a' });
    expect(r.statusCode).toBe(409);
    expect(mocks.setups.has('cs_a')).toBe(true);

    mocks.sessions = [];
    const gone = await a.inject({ method: 'DELETE', url: '/api/call-setups/cs_a' });
    expect(gone.statusCode).toBe(200);
    expect(mocks.setups.has('cs_a')).toBe(false);
  });
});

describe('converting account templates to setups', () => {
  function putSession(s: SessionRecord) {
    mocks.strings.set(`session:${s.id}`, JSON.stringify(s));
    const set = mocks.sets.get('sessions:index') ?? new Set<string>();
    set.add(s.id);
    mocks.sets.set('sessions:index', set);
  }
  const readSession = (id: string) => JSON.parse(mocks.strings.get(`session:${id}`)!) as SessionRecord;

  it('turns each account template into a setup and points its calls at it, once', async () => {
    const tokenAccount = {
      ...oauthAccount,
      id: 'conn-token',
      name: 'Events',
      ghlAuthType: 'api_token',
      ghlApiToken: 'pit-events',
      ghlRefreshToken: undefined,
      ghlLocationId: 'loc-events',
      attendanceTags: { attended: 'came' },
    } as StoredConnection;
    const plain = { ...oauthAccount, id: 'conn-plain', name: 'Plain', ghlRefreshToken: undefined, ghlLocationId: '' } as StoredConnection;
    mocks.connections = [tokenAccount, { ...oauthAccount }, plain];
    const own = { ...baseActions, tags: { attended: 'this-call-only' } };
    putSession({ id: 's1', connectionId: 'conn-token', attendanceActions: own } as SessionRecord);
    putSession({ id: 's2', connectionId: 'conn-plain', attendanceActionConnectionId: 'conn-oauth' } as SessionRecord);
    putSession({ id: 's3', connectionId: 'conn-plain' } as SessionRecord);

    const result = await convertAccountTemplatesToSetups();
    // Events has a template; Sarah's login is relied on by s2; Plain has neither.
    expect(result).toEqual({ skipped: false, setupsCreated: 2, callsLinked: 2 });

    const setups = Array.from(mocks.setups.values());
    const events = setups.find((s) => s.convertedFromConnectionId === 'conn-token')!;
    expect(events).toMatchObject({ name: 'Events', method: 'api', ghlLocationId: 'loc-events', ghlApiToken: 'pit-events' });
    expect(events.actions.tags).toEqual({ attended: 'came' });
    const sarah = setups.find((s) => s.convertedFromConnectionId === 'conn-oauth')!;
    expect(sarah).toMatchObject({ method: 'api', credentialsConnectionId: 'conn-oauth' });
    expect(sarah.ghlApiToken).toBeUndefined();

    // Calls keep their own copy, untouched.
    expect(readSession('s1')).toMatchObject({ attendanceActionSetupId: events.id, attendanceActions: own });
    expect(readSession('s2').attendanceActionSetupId).toBe(sarah.id);
    expect(readSession('s3').attendanceActionSetupId).toBeUndefined();

    expect((await convertAccountTemplatesToSetups()).skipped).toBe(true);
    expect(mocks.setups.size).toBe(2);
  });
});
