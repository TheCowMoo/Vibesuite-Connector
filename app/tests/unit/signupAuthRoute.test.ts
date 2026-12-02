import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { SignupRecord } from '../../src/domain/signup';
import type { UserRecord } from '../../src/domain/authStore';
import { planFor, type WorkspaceRecord } from '../../src/domain/workspace';

const mocks = vi.hoisted(() => ({
  acceptSignup: vi.fn(),
  getSignupByTokenHash: vi.fn(),
  getSignupAttempts: vi.fn(),
  bumpSignupAttempts: vi.fn(),
  issueLogin: vi.fn(),
  resolveSession: vi.fn(),
  publicUser: vi.fn(),
  ensureUserWorkspace: vi.fn(),
  listUserWorkspaces: vi.fn(),
  getWorkspace: vi.fn(),
  ensureDefaultWorkspace: vi.fn(),
  addWorkspaceMember: vi.fn(),
}));

vi.mock('../../src/domain/auth', () => ({
  acceptInvite: vi.fn(),
  changePassword: vi.fn(),
  createOwner: vi.fn(),
  endSession: vi.fn(),
  issueLogin: mocks.issueLogin,
  loginWithPassword: vi.fn(),
  needsSetup: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  resolveSession: mocks.resolveSession,
}));

vi.mock('../../src/domain/authStore', () => ({
  publicUser: mocks.publicUser,
  findInviteByTokenHash: vi.fn(),
  getPasswordResetAttempts: vi.fn(),
  bumpPasswordResetAttempts: vi.fn(),
}));

vi.mock('../../src/domain/signupService', () => ({ acceptSignup: mocks.acceptSignup }));

vi.mock('../../src/domain/signupStore', () => ({
  getSignupByTokenHash: mocks.getSignupByTokenHash,
  getSignupAttempts: mocks.getSignupAttempts,
  bumpSignupAttempts: mocks.bumpSignupAttempts,
}));

vi.mock('../../src/domain/workspaceStore', () => ({
  addWorkspaceMember: mocks.addWorkspaceMember,
  ensureDefaultWorkspace: mocks.ensureDefaultWorkspace,
  ensureUserWorkspace: mocks.ensureUserWorkspace,
  listUserWorkspaces: mocks.listUserWorkspaces,
  getWorkspace: mocks.getWorkspace,
}));

vi.mock('../../src/api/middleware/requireAuth', () => ({
  getAuthUser: vi.fn(),
  getRequestWorkspace: vi.fn(),
  userIsPlatformStaff: () => false,
  WORKSPACE_COOKIE_NAME: 'vibesuite_workspace',
}));

import { authRoutes } from '../../src/api/routes/auth';

function workspace(overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id: 'ws-1',
    name: 'Acme Events',
    slug: 'acme-events',
    status: 'active',
    branding: { logoUrl: 'https://cdn.example.com/acme.png', accentColor: '#123456' },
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
    createdBy: 'signup-webhook',
    createdAt: 100,
    expiresAt: Date.now() + 60_000,
    status: 'pending',
    ...overrides,
  };
}

function user(): UserRecord {
  return {
    id: 'u-new',
    email: 'jane@example.com',
    emailLower: 'jane@example.com',
    name: 'Jane Doe',
    role: 'viewer',
    status: 'active',
    passwordHash: 'scrypt$stored',
    createdAt: 100,
  };
}

async function build(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(authRoutes);
  await app.ready();
  return app;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSignupByTokenHash.mockResolvedValue(signupRecord());
  mocks.getSignupAttempts.mockResolvedValue(0);
  mocks.bumpSignupAttempts.mockResolvedValue(1);
  mocks.acceptSignup.mockResolvedValue(user());
  mocks.issueLogin.mockResolvedValue({ token: 'session-token', expiresAt: Date.now() + 60_000 });
  mocks.publicUser.mockImplementation((u: UserRecord) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    createdAt: u.createdAt,
  }));
  mocks.ensureUserWorkspace.mockResolvedValue({
    workspaceId: 'ws-1',
    userId: 'u-new',
    role: 'viewer',
    status: 'active',
    joinedAt: 1,
  });
  mocks.listUserWorkspaces.mockResolvedValue([
    {
      id: 'ws-1',
      name: 'Acme Events',
      slug: 'acme-events',
      status: 'active',
      branding: {},
      plan: planFor('starter'),
      role: 'viewer',
    },
  ]);
  mocks.getWorkspace.mockResolvedValue(workspace());
  mocks.ensureDefaultWorkspace.mockResolvedValue(workspace());
  mocks.addWorkspaceMember.mockResolvedValue(undefined);
});

describe('GET /api/auth/signup-info', () => {
  it('returns the fixed email and branding without consuming the token', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/signup-info?token=raw-token',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toMatchObject({
      email: 'jane@example.com',
      name: 'Jane Doe',
      role: 'viewer',
      workspace: { id: 'ws-1', name: 'Acme Events' },
    });
    expect(mocks.getSignupByTokenHash).toHaveBeenCalledWith(
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
    await app.close();
  });

  it('reports unknown, used and expired links', async () => {
    const app = await build();

    mocks.getSignupByTokenHash.mockResolvedValueOnce(null);
    const unknown = await app.inject({ method: 'GET', url: '/api/auth/signup-info?token=x' });
    expect(unknown.statusCode).toBe(404);

    mocks.getSignupByTokenHash.mockResolvedValueOnce(signupRecord({ status: 'accepted' }));
    const used = await app.inject({ method: 'GET', url: '/api/auth/signup-info?token=x' });
    expect(used.statusCode).toBe(410);
    expect(used.json().error).toContain('already been used');

    mocks.getSignupByTokenHash.mockResolvedValueOnce(
      signupRecord({ status: 'pending', expiresAt: Date.now() - 1 }),
    );
    const expired = await app.inject({ method: 'GET', url: '/api/auth/signup-info?token=x' });
    expect(expired.statusCode).toBe(410);
    expect(expired.json().error).toContain('expired');
    await app.close();
  });
});

describe('POST /api/auth/accept-signup', () => {
  it('creates the session and workspace cookie after a valid submit', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/accept-signup',
      payload: {
        token: 'raw-token',
        name: 'Jane Doe',
        password: 'a long enough password',
        confirmPassword: 'a long enough password',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ok: true,
      user: { id: 'u-new', email: 'jane@example.com' },
      role: 'viewer',
      workspace: { id: 'ws-1' },
      // A brand-new client: the panel offers the walkthrough and shows the client view straight away.
      showWelcome: true,
      platformStaff: false,
    });
    expect(mocks.acceptSignup).toHaveBeenCalledWith({
      token: 'raw-token',
      name: 'Jane Doe',
      password: 'a long enough password',
      confirmPassword: 'a long enough password',
    });
    const cookies = String(res.headers['set-cookie']);
    expect(cookies).toContain('vibesuite_session=session-token');
    expect(cookies).toContain('vibesuite_workspace=ws-1');
    await app.close();
  });

  it('requires a confirmation before doing any work', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/accept-signup',
      payload: { token: 'raw-token', password: 'a long enough password' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('confirmPassword');
    expect(mocks.acceptSignup).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects unknown tokens before writing a rate-limit key', async () => {
    mocks.getSignupByTokenHash.mockResolvedValue(null);
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/accept-signup',
      payload: {
        token: 'unknown',
        password: 'a long enough password',
        confirmPassword: 'a long enough password',
      },
    });
    expect(res.statusCode).toBe(410);
    expect(mocks.getSignupAttempts).not.toHaveBeenCalled();
    expect(mocks.bumpSignupAttempts).not.toHaveBeenCalled();
    await app.close();
  });

  it('rate-limits a valid token after ten attempts', async () => {
    mocks.getSignupAttempts.mockResolvedValue(10);
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/accept-signup',
      payload: {
        token: 'raw-token',
        password: 'a long enough password',
        confirmPassword: 'a long enough password',
      },
    });
    expect(res.statusCode).toBe(429);
    expect(mocks.acceptSignup).not.toHaveBeenCalled();
    await app.close();
  });
});
