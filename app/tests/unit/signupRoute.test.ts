import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { SignupRecord } from '../../src/domain/signup';
import { planFor, type WorkspaceRecord } from '../../src/domain/workspace';

const mocks = vi.hoisted(() => ({
  createSignupInvite: vi.fn(),
  bumpSignupAttempts: vi.fn(),
  deleteSignupIdempotency: vi.fn(),
  getSignup: vi.fn(),
  getSignupAttempts: vi.fn(),
  getSignupIdempotency: vi.fn(),
  revealSignupToken: vi.fn(),
  saveSignupIdempotency: vi.fn(),
  getWorkspace: vi.fn(),
  listAllWorkspaces: vi.fn(),
}));

vi.mock('../../src/domain/signupService', () => ({
  createSignupInvite: mocks.createSignupInvite,
}));

vi.mock('../../src/domain/signupStore', () => ({
  bumpSignupAttempts: mocks.bumpSignupAttempts,
  deleteSignupIdempotency: mocks.deleteSignupIdempotency,
  getSignup: mocks.getSignup,
  getSignupAttempts: mocks.getSignupAttempts,
  getSignupIdempotency: mocks.getSignupIdempotency,
  revealSignupToken: mocks.revealSignupToken,
  saveSignupIdempotency: mocks.saveSignupIdempotency,
}));

vi.mock('../../src/domain/workspaceStore', () => ({
  getWorkspace: mocks.getWorkspace,
  listAllWorkspaces: mocks.listAllWorkspaces,
}));

import { signupRoutes } from '../../src/api/routes/signups';

const SECRET = 'test-signup-secret';

function workspace(overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id: 'ws-1',
    name: 'Acme Events',
    slug: 'acme-events',
    status: 'active',
    branding: {},
    plan: planFor('starter'),
    createdBy: 'u-owner',
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

function signupRecord(overrides: Partial<SignupRecord> = {}): SignupRecord {
  return {
    id: 'signup-1',
    workspaceId: 'ws-1',
    email: 'jane@example.com',
    emailLower: 'jane@example.com',
    name: 'Jane Doe',
    role: 'viewer',
    tokenHash: 'hash-1',
    tokenSealed: 'raw-token',
    createdBy: 'signup-webhook',
    createdAt: 100,
    expiresAt: Date.now() + 60_000,
    status: 'pending',
    ...overrides,
  };
}

function inviteResult(deliveryOk = true) {
  const record = signupRecord({
    deliveryOk,
    deliveryVia: deliveryOk ? 'ghl' : 'none',
    ...(deliveryOk ? {} : { deliveryDetail: 'no system email configured' }),
  });
  return {
    record,
    token: 'raw-token',
    signupUrl: 'https://connect.example.com/signup?token=raw-token',
    delivery: deliveryOk
      ? { ok: true, via: 'ghl' as const }
      : { ok: false, via: 'none' as const, detail: 'no system email configured' },
  };
}

async function build(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(signupRoutes);
  await app.ready();
  return app;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getWorkspace.mockResolvedValue(workspace());
  mocks.listAllWorkspaces.mockResolvedValue([workspace()]);
  mocks.getSignupAttempts.mockResolvedValue(0);
  mocks.bumpSignupAttempts.mockResolvedValue(1);
  mocks.getSignupIdempotency.mockResolvedValue(null);
  mocks.revealSignupToken.mockImplementation(
    (record: { tokenSealed?: string }) => record.tokenSealed ?? null,
  );
  mocks.saveSignupIdempotency.mockResolvedValue(undefined);
  mocks.deleteSignupIdempotency.mockResolvedValue(undefined);
  mocks.createSignupInvite.mockResolvedValue(inviteResult(false));
});

describe('POST /webhooks/signup', () => {
  it('rejects a missing or wrong secret', async () => {
    const app = await build();
    const missing = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      payload: { email: 'jane@example.com', workspaceId: 'ws-1' },
    });
    expect(missing.statusCode).toBe(401);

    const wrong = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': 'nope' },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(mocks.createSignupInvite).not.toHaveBeenCalled();
    await app.close();
  });

  it('validates the payload before touching the workspace', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'not-an-email', workspaceId: 'ws-1' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('valid email');
    expect(mocks.getWorkspace).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns 404 for an unknown workspace', async () => {
    mocks.getWorkspace.mockResolvedValue(null);
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'missing' },
    });
    expect(res.statusCode).toBe(404);
    expect(mocks.createSignupInvite).not.toHaveBeenCalled();
    await app.close();
  });

  it('defaults to link-return with no email and no delivery object', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1', name: 'Jane' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.signup).toMatchObject({ email: 'jane@example.com', role: 'viewer' });
    expect(body.signupUrl).toContain('/signup?token=');
    expect(body.delivery).toBeUndefined();
    expect(mocks.createSignupInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'jane@example.com',
        workspace: expect.objectContaining({ id: 'ws-1' }),
        sendEmail: false,
      }),
    );
    await app.close();
  });

  it('also returns the URL when optional email delivery failed', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1', sendEmail: true },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.signupUrl).toContain('/signup?token=');
    expect(body.delivery).toMatchObject({ ok: false, via: 'none' });
    expect(mocks.createSignupInvite).toHaveBeenCalledWith(
      expect.objectContaining({ sendEmail: true }),
    );
    await app.close();
  });

  it('also returns the URL when optional email delivery succeeded', async () => {
    mocks.createSignupInvite.mockResolvedValue(inviteResult(true));
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1', sendEmail: true },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().signupUrl).toContain('/signup?token=');
    expect(res.json().delivery).toMatchObject({ ok: true, via: 'ghl' });
    await app.close();
  });

  it('returns the same live link for a repeated eventId', async () => {
    mocks.getSignupIdempotency.mockResolvedValue('signup-1');
    mocks.getSignup.mockResolvedValue(signupRecord({ deliveryOk: true, deliveryVia: 'ghl' }));
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1', eventId: 'evt-1' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ok: true,
      duplicate: true,
      signup: { id: 'signup-1', status: 'pending' },
      signupUrl: expect.stringContaining('/signup?token=raw-token'),
      delivery: { ok: true, via: 'ghl' },
    });
    expect(mocks.createSignupInvite).not.toHaveBeenCalled();
    await app.close();
  });

  it('does not replay a consumed link on a duplicate eventId', async () => {
    mocks.getSignupIdempotency.mockResolvedValue('signup-1');
    mocks.getSignup.mockResolvedValue(
      signupRecord({ status: 'accepted', deliveryOk: true, deliveryVia: 'ghl' }),
    );
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1', eventId: 'evt-1' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      duplicate: true,
      signup: { status: 'accepted' },
      retryable: true,
    });
    expect(res.json().signupUrl).toBeUndefined();
    await app.close();
  });

  it('rate-limits repeated links for the same email', async () => {
    mocks.getSignupAttempts.mockResolvedValue(3);
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { 'x-vibesuite-secret': SECRET },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1' },
    });
    expect(res.statusCode).toBe(429);
    expect(mocks.createSignupInvite).not.toHaveBeenCalled();
    await app.close();
  });

  it('accepts the secret as a bearer token or query fallback', async () => {
    const app = await build();
    const bearer = await app.inject({
      method: 'POST',
      url: '/webhooks/signup',
      headers: { authorization: `Bearer ${SECRET}` },
      payload: { email: 'jane@example.com', workspaceId: 'ws-1' },
    });
    expect(bearer.statusCode).toBe(201);

    const query = await app.inject({
      method: 'POST',
      url: `/webhooks/signup?key=${SECRET}`,
      payload: { email: 'jane@example.com', workspaceId: 'ws-1' },
    });
    expect(query.statusCode).toBe(201);
    await app.close();
  });
});
