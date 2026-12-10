import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import type { SessionRecord } from '../../src/domain/sessionStore';
import type { StoredConnection } from '../../src/domain/connection';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  saveSession: vi.fn(),
  getConnection: vi.fn(),
  getCallSetup: vi.fn(),
  getAttendance: vi.fn(),
  dispatchSession: vi.fn(),
  syncSession: vi.fn(),
}));

vi.mock('../../src/domain/sessionStore', async () => {
  const actual = await vi.importActual<typeof import('../../src/domain/sessionStore')>(
    '../../src/domain/sessionStore',
  );
  return {
    ...actual,
    getSession: mocks.getSession,
    saveSession: mocks.saveSession,
    listSessions: vi.fn(),
    createSession: vi.fn(),
    deleteSession: vi.fn(),
  };
});
vi.mock('../../src/domain/connectionStore', () => ({ getConnection: mocks.getConnection }));
vi.mock('../../src/domain/callSetupStore', () => ({ getCallSetup: mocks.getCallSetup }));
vi.mock('../../src/domain/attendanceStore', () => ({ getAttendance: mocks.getAttendance }));
vi.mock('../../src/workers/attendance', () => ({
  dispatchSession: mocks.dispatchSession,
  syncSession: mocks.syncSession,
}));
vi.mock('../../src/video', () => ({ getProvider: vi.fn() }));
vi.mock('../../src/domain/attendanceWorkflows', () => ({
  applyWorkflowPreview: vi.fn(),
  assignWorkflowToPerson: vi.fn(),
  previewWorkflowAssignments: vi.fn(),
  WorkflowRoutingError: class WorkflowRoutingError extends Error {},
}));

import { sessionRoutes } from '../../src/api/routes/sessions';
import type { StoredCallSetup } from '../../src/domain/callSetup';
import { seal } from '../../src/lib/crypto';
import { env } from '../../src/config/env';

const session: SessionRecord = {
  id: 'sess-1',
  provider: 'zoom',
  externalId: '123',
  title: 'November webinar',
  connectionId: 'call-conn',
  startTime: '2026-01-01T10:00:00.000Z',
  endTime: '2026-01-01T11:00:00.000Z',
  status: 'synced',
  createdAt: 1,
};

const conn = {
  id: 'action-conn',
  name: 'Main GHL',
  status: 'active',
  googleCalendarId: 'primary',
  googleAuthType: 'oauth',
  ghlAuthType: 'api_token',
  ghlLocationId: 'loc-1',
  attendanceDeliveryMode: 'both',
  attendanceTags: { attended: 'old-tag' },
  attendanceWorkflows: [{ id: 'w1', workflowId: 'flow-1', name: 'Workflow one' }],
  attendanceWorkflowRules: [],
  attendanceAiWorkflow: { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 },
  attendanceRules: [],
  attendanceRoster: { url: 'https://example.com/report', shape: 'flat' },
  attendanceRosterToken: 'account-token',
  createdAt: 1,
  updatedAt: 1,
} as StoredConnection;

const setup: StoredCallSetup = {
  id: 'cs_1',
  name: 'Masterclass follow-up',
  method: 'api',
  ghlLocationId: 'loc-setup',
  ghlApiToken: 'setup-token',
  resultWebhooks: { noShow: 'https://hooks.example.com/replay' },
  actions: {
    deliveryMode: 'both',
    tags: { attended: 'setup-tag' },
    workflows: [{ id: 'w1', workflowId: 'flow-1', name: 'Workflow one' }],
    workflowRules: [],
    aiWorkflow: { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 },
    rules: [],
    roster: { url: 'https://example.com/report', shape: 'flat' },
    rosterTokenSealed: seal('setup-roster-token', env.CREDENTIALS_ENCRYPTION_KEY),
    updatedAt: 1,
  },
  createdAt: 1,
  updatedAt: 1,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getCallSetup.mockImplementation(async (id: string) => (id === 'cs_1' ? JSON.parse(JSON.stringify(setup)) : null));
  mocks.getSession.mockResolvedValue({ ...session });
  mocks.saveSession.mockResolvedValue(undefined);
  mocks.getConnection.mockResolvedValue({ ...conn });
});

describe('session after-call action routes', () => {
  it('saves a call-specific copy and never returns the sealed token', async () => {
    mocks.getSession.mockResolvedValue({ ...session, attendanceActionSetupId: 'cs_1' });
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({
      method: 'PUT',
      url: '/api/sessions/sess-1/attendance-actions',
      payload: {
        attendanceDeliveryMode: 'api',
        attendanceTags: { attended: 'november' },
        attendanceWorkflows: [{ id: 'w1', workflowId: 'flow-1', name: 'Workflow one' }],
        attendanceWorkflowRules: [
          { id: 'r1', name: 'Attended', enabled: true, conditions: [], workflowId: 'flow-1' },
        ],
        attendanceAiWorkflow: { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 },
        attendanceRules: [],
        attendanceRoster: { url: 'https://example.com/report', shape: 'flat', token: '' },
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.session.attendanceActions.deliveryMode).toBe('api');
    expect(body.session.attendanceActions.tags.attended).toBe('november');
    expect(body.session.attendanceActions.rosterTokenSet).toBe(true);
    expect(body.session.attendanceActions.rosterTokenSealed).toBeUndefined();
    const saved = mocks.saveSession.mock.calls[0][0] as SessionRecord;
    expect(saved.attendanceActionSetupId).toBe('cs_1');
    // A setup-based call never falls back to an account.
    expect(saved.attendanceActionConnectionId).toBeUndefined();
    expect(saved.attendanceActions).toEqual(expect.objectContaining({ tags: { attended: 'november' }, copiedFromSetupId: 'cs_1' }));
    expect(mocks.getConnection).not.toHaveBeenCalled();
  });

  it('gives a call without a setup no after-call actions, even with a Google account', async () => {
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({
      method: 'PUT',
      url: '/api/sessions/sess-1/attendance-actions',
      payload: { attendanceDeliveryMode: 'api' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatch(/after-call setup/);
    expect(mocks.saveSession).not.toHaveBeenCalled();
  });

  it('copies the setup, and its result webhooks, when a call picks it', async () => {
    mocks.getSession.mockResolvedValue({ ...session, attendanceActionConnectionId: 'action-conn' });
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({
      method: 'PATCH',
      url: '/api/sessions/sess-1',
      payload: { attendanceActionSetupId: 'cs_1' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.session.attendanceActionSetupId).toBe('cs_1');
    expect(body.session.attendanceActionConnectionId).toBeUndefined();
    expect(body.session.attendanceActions.tags.attended).toBe('setup-tag');
    expect(body.session.attendanceResultWebhooks).toEqual({ noShow: 'https://hooks.example.com/replay' });
  });

  it("keeps a call's own edits when the same setup is picked again", async () => {
    const own = { ...setup.actions, tags: { attended: 'edited-for-this-call' }, copiedFromSetupId: 'cs_1' };
    mocks.getSession.mockResolvedValue({ ...session, attendanceActionSetupId: 'cs_1', attendanceActions: own });
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({ method: 'PATCH', url: '/api/sessions/sess-1', payload: { attendanceActionSetupId: 'cs_1' } });
    expect(response.json().session.attendanceActions.tags.attended).toBe('edited-for-this-call');

    const reset = await app.inject({ method: 'POST', url: '/api/sessions/sess-1/attendance-actions/from-account' });
    expect(reset.statusCode).toBe(200);
    expect(reset.json().session.attendanceActions.tags.attended).toBe('setup-tag');
  });

  it('rejects a setup from another workspace', async () => {
    const app = Fastify();
    await app.register(sessionRoutes);
    const response = await app.inject({ method: 'PATCH', url: '/api/sessions/sess-1', payload: { attendanceActionSetupId: 'cs_other' } });
    expect(response.statusCode).toBe(400);
    expect(mocks.saveSession).not.toHaveBeenCalled();
  });

  it('reloads the template when the action account changes', async () => {
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({
      method: 'PATCH',
      url: '/api/sessions/sess-1',
      payload: { attendanceActionConnectionId: 'action-conn' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.session.attendanceActionConnectionId).toBe('action-conn');
    expect(body.session.attendanceActions.tags.attended).toBe('old-tag');
    expect(mocks.saveSession).toHaveBeenCalled();
  });

  it('saves simple result webhooks without needing an action account', async () => {
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({
      method: 'PUT',
      url: '/api/sessions/sess-1/result-webhooks',
      payload: {
        attended: 'https://hooks.example.com/attended',
        noShow: 'https://hooks.example.com/no-show',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().session.attendanceResultWebhooks).toEqual({
      attended: 'https://hooks.example.com/attended',
      noShow: 'https://hooks.example.com/no-show',
    });
    expect(mocks.getConnection).not.toHaveBeenCalled();
    expect(mocks.saveSession).toHaveBeenCalled();
  });

  it('rejects an unsafe simple webhook URL', async () => {
    const app = Fastify();
    await app.register(sessionRoutes);

    const response = await app.inject({
      method: 'PUT',
      url: '/api/sessions/sess-1/result-webhooks',
      payload: { attended: 'javascript:alert(1)' },
    });

    expect(response.statusCode).toBe(400);
  });
});
