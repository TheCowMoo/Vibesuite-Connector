import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/api/middleware/requireAuth', () => ({
  getRequestWorkspace: vi.fn(() => ({ workspaceId: 'ws-1', role: 'owner' })),
}));

vi.mock('../../src/domain/workspaceStore', () => ({
  getWorkspace: vi.fn(),
}));

import { requireWorkspaceFeature } from '../../src/api/middleware/workspacePlan';
import { getWorkspace } from '../../src/domain/workspaceStore';
import { planFor, type WorkspaceRecord } from '../../src/domain/workspace';

const getWorkspaceMock = getWorkspace as unknown as ReturnType<typeof vi.fn>;

function workspaceWith(limits: Partial<WorkspaceRecord['plan']['limits']> = {}): WorkspaceRecord {
  return {
    id: 'ws-1',
    name: 'Acme',
    slug: 'acme',
    status: 'active',
    branding: {},
    plan: { ...planFor('trial'), limits: { ...planFor('trial').limits, ...limits } },
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 1,
  };
}

function replyFixture() {
  const reply = {
    statusCode: 0,
    body: undefined as unknown,
    code(value: number) { reply.statusCode = value; return reply; },
    send(value: unknown) { reply.body = value; return reply; },
  };
  return reply;
}

describe('workspace plan gates', () => {
  beforeEach(() => vi.clearAllMocks());

  it('allows AI when the workspace plan includes it', async () => {
    getWorkspaceMock.mockResolvedValue(workspaceWith());
    const reply = replyFixture();
    const result = await requireWorkspaceFeature({} as never, reply as never, 'ai');
    expect(result?.id).toBe('ws-1');
    expect(reply.statusCode).toBe(0);
  });

  it('blocks AI, deliverability and branding with a plan message', async () => {
    getWorkspaceMock.mockResolvedValue(workspaceWith({
      aiEnabled: false,
      deliverabilityEnabled: false,
      customBranding: false,
    }));

    for (const feature of ['ai', 'deliverability', 'customBranding'] as const) {
      const reply = replyFixture();
      const result = await requireWorkspaceFeature({} as never, reply as never, feature);
      expect(result).toBeNull();
      expect(reply.statusCode).toBe(403);
      expect(String((reply.body as { error: string }).error)).toContain('not included');
    }
  });

  it('falls back to an unrestricted workspace when auth is disabled', async () => {
    getWorkspaceMock.mockResolvedValue(null);
    const reply = replyFixture();
    const result = await requireWorkspaceFeature({} as never, reply as never, 'ai');
    expect(result?.id).toBe('default');
    expect(reply.statusCode).toBe(0);
  });
});
