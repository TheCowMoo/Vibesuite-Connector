import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORKSPACE_ID,
  planFor,
  publicWorkspace,
  roleAtLeast,
  workspaceSlug,
  type WorkspaceRecord,
} from '../../src/domain/workspace';

describe('workspace plans', () => {
  it('has a bounded catalog and returns fresh limits', () => {
    const trial = planFor('trial');
    expect(trial.limits.maxConnections).toBeGreaterThan(0);
    expect(trial.limits.monthlyInvitations).toBeGreaterThan(0);
    const custom = planFor('not-a-tier' as never);
    expect(custom.tier).toBe('trial');
    trial.limits.maxConnections = 999;
    expect(planFor('trial').limits.maxConnections).not.toBe(999);
  });

  it('makes readable slugs and role comparisons', () => {
    expect(workspaceSlug('  Acme Events & Co.  ')).toBe('acme-events-co');
    expect(workspaceSlug('***')).toBe('workspace');
    expect(roleAtLeast('owner', 'admin')).toBe(true);
    expect(roleAtLeast('viewer', 'member')).toBe(false);
    expect(roleAtLeast('admin', 'admin')).toBe(true);
  });

  it('returns only the summary fields a client needs', () => {
    const workspace: WorkspaceRecord = {
      id: 'ws-1',
      name: 'Acme',
      slug: 'acme',
      status: 'active',
      branding: { accentColor: '#112233' },
      plan: planFor('starter'),
      billingOwnerId: 'agency-1',
      createdBy: 'agency-1',
      createdAt: 1,
      updatedAt: 2,
    };
    const summary = publicWorkspace(workspace, 'admin');
    expect(summary).toMatchObject({
      id: 'ws-1',
      name: 'Acme',
      role: 'admin',
      billingOwnerId: 'agency-1',
    });
    expect(summary).not.toHaveProperty('createdBy');
  });

  it('uses the stable default id for legacy installations', () => {
    expect(DEFAULT_WORKSPACE_ID).toBe('default');
  });
});
