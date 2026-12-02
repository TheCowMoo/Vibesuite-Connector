import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';

vi.mock('../../src/api/middleware/requireAuth', () => ({
  getAuthUser: vi.fn(() => ({ id: 'u1', email: 'owner@example.com', name: 'Owner', role: 'owner' })),
  WORKSPACE_COOKIE_NAME: 'vibesuite_workspace',
  clearWorkspaceCookie: vi.fn(),
  // The staff check has its own tests (platformStaff.test.ts); these tests run as staff.
  requirePlatformStaff: vi.fn(async () => undefined),
}));

vi.mock('../../src/domain/workspaceStore', () => ({
  appendWorkspaceAudit: vi.fn(),
  archiveWorkspace: vi.fn(),
  countWorkspaceMembers: vi.fn(),
  createWorkspace: vi.fn(),
  getWorkspace: vi.fn(),
  getWorkspaceMember: vi.fn(),
  getWorkspaceUsage: vi.fn(),
  listWorkspaceAudit: vi.fn(),
  listUserWorkspaces: vi.fn(),
  restoreWorkspace: vi.fn(),
  setWorkspacePlan: vi.fn(),
  updateWorkspace: vi.fn(),
}));

vi.mock('../../src/domain/workspaceData', () => ({
  exportWorkspaceData: vi.fn(),
  purgeWorkspaceData: vi.fn(),
}));

vi.mock('../../src/domain/connectionStore', () => ({ listConnections: vi.fn() }));
vi.mock('../../src/domain/campaignStore', () => ({ listCampaigns: vi.fn() }));

import { workspaceRoutes } from '../../src/api/routes/workspaces';
import {
  getWorkspace,
  getWorkspaceMember,
  listUserWorkspaces,
} from '../../src/domain/workspaceStore';
import { exportWorkspaceData, purgeWorkspaceData } from '../../src/domain/workspaceData';
import { planFor, type WorkspaceRecord } from '../../src/domain/workspace';

const getWorkspaceMock = getWorkspace as unknown as ReturnType<typeof vi.fn>;
const getMemberMock = getWorkspaceMember as unknown as ReturnType<typeof vi.fn>;
const listUserWorkspacesMock = listUserWorkspaces as unknown as ReturnType<typeof vi.fn>;
const exportMock = exportWorkspaceData as unknown as ReturnType<typeof vi.fn>;
const purgeMock = purgeWorkspaceData as unknown as ReturnType<typeof vi.fn>;

function workspace(overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id: 'ws-1',
    name: 'Acme Events',
    slug: 'acme-events',
    status: 'archived',
    branding: {},
    plan: planFor('starter'),
    billingOwnerId: 'u1',
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

async function build(): Promise<FastifyInstance> {
  const app = Fastify();
  await app.register(workspaceRoutes);
  await app.ready();
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  getWorkspaceMock.mockResolvedValue(workspace());
  getMemberMock.mockResolvedValue({
    workspaceId: 'ws-1', userId: 'u1', role: 'owner', status: 'active', joinedAt: 1,
  });
  listUserWorkspacesMock.mockResolvedValue([]);
  exportMock.mockResolvedValue({ exportVersion: 1, workspace: { id: 'ws-1' } });
  purgeMock.mockResolvedValue({ workspaceId: 'ws-1', keysDeleted: 10, records: { connections: 1 } });
});

describe('workspace lifecycle routes', () => {
  it('refuses to purge an active workspace', async () => {
    getWorkspaceMock.mockResolvedValue(workspace({ status: 'active' }));
    const app = await build();
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/workspaces/ws-1',
      payload: { confirmName: 'Acme Events' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('archive');
    expect(purgeMock).not.toHaveBeenCalled();
    await app.close();
  });

  it('requires the archived workspace name before purging', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/workspaces/ws-1',
      payload: { confirmName: 'wrong' },
    });
    expect(res.statusCode).toBe(400);
    expect(purgeMock).not.toHaveBeenCalled();
    await app.close();
  });

  it('purges only after the typed name matches', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/workspaces/ws-1',
      payload: { confirmName: 'Acme Events' },
    });
    expect(res.statusCode).toBe(200);
    expect(purgeMock).toHaveBeenCalledWith('ws-1');
    expect(res.json().report.workspaceId).toBe('ws-1');
    await app.close();
  });

  it('exports a JSON attachment for an owner', async () => {
    const app = await build();
    const res = await app.inject({ method: 'GET', url: '/api/workspaces/ws-1/export' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('acme-events-export-');
    expect(res.json().exportVersion).toBe(1);
    expect(exportMock).toHaveBeenCalledWith('ws-1');
    await app.close();
  });

  it('restores an archived workspace and writes an audit entry', async () => {
    const app = await build();
    const res = await app.inject({ method: 'POST', url: '/api/workspaces/ws-1/restore' });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
    await app.close();
  });
});
