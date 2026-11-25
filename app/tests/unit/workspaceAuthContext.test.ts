import { describe, expect, it, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('../../src/config/env', () => ({
  env: {
    AUTH_ENABLED: true,
    AUTH_COOKIE_NAME: 'sid',
    SESSION_TTL_DAYS: 1,
    OAUTH_BASE_URL: 'http://localhost',
  },
}));

vi.mock('../../src/domain/auth', () => ({
  resolveSession: vi.fn(),
}));

vi.mock('../../src/domain/workspaceStore', () => ({
  listUserMemberships: vi.fn(),
  ensureUserWorkspace: vi.fn(),
  getWorkspace: vi.fn(),
}));

import { registerAuth } from '../../src/api/middleware/requireAuth';
import { resolveSession } from '../../src/domain/auth';
import { getWorkspace, listUserMemberships } from '../../src/domain/workspaceStore';
import { currentWorkspaceId } from '../../src/domain/workspaceContext';

const resolveSessionMock = resolveSession as unknown as ReturnType<typeof vi.fn>;
const membershipsMock = listUserMemberships as unknown as ReturnType<typeof vi.fn>;
const workspaceMock = getWorkspace as unknown as ReturnType<typeof vi.fn>;

const user = {
  id: 'user-1',
  email: 'user@example.com',
  emailLower: 'user@example.com',
  name: 'User',
  role: 'member',
  status: 'active',
  passwordHash: '',
  createdAt: 1,
};

describe('request workspace context', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveSessionMock.mockResolvedValue(user);
    membershipsMock.mockResolvedValue([
      { workspaceId: 'ws-a', userId: 'user-1', role: 'owner', status: 'active', joinedAt: 1 },
    ]);
    workspaceMock.mockImplementation(async (id: string) => ({
      id,
      name: id,
      slug: id,
      status: 'active',
      branding: {},
      plan: { tier: 'trial', limits: {} },
      createdBy: 'user-1',
      createdAt: 1,
      updatedAt: 1,
    }));
  });

  it('runs the route inside the server-resolved workspace', async () => {
    const app = Fastify();
    registerAuth(app);
    app.get('/api/who', async () => ({ workspaceId: currentWorkspaceId() }));

    const res = await app.inject({ method: 'GET', url: '/api/who', headers: { cookie: 'sid=token' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ workspaceId: 'ws-a' });
    await app.close();
  });

  it('blocks a data route when the user has no workspace membership', async () => {
    membershipsMock.mockResolvedValue([]);
    const app = Fastify();
    registerAuth(app);
    app.get('/api/who', async () => ({ ok: true }));

    const res = await app.inject({ method: 'GET', url: '/api/who', headers: { cookie: 'sid=token' } });
    expect(res.statusCode).toBe(403);
    await app.close();
  });
});
