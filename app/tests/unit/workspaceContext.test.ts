import { describe, expect, it } from 'vitest';
import {
  currentWorkspaceId,
  recordVisible,
  runInWorkspace,
  scopedWorkspaceId,
  workspaceForWrite,
} from '../../src/domain/workspaceContext';

describe('workspace request context', () => {
  it('defaults writes to the Default workspace outside a request', () => {
    expect(currentWorkspaceId()).toBeUndefined();
    expect(scopedWorkspaceId()).toBeUndefined();
    expect(workspaceForWrite()).toBe('default');
    expect(recordVisible(undefined)).toBe(true);
    expect(recordVisible('anything')).toBe(true);
  });

  it('isolates records while a workspace is active', () => {
    runInWorkspace({ workspaceId: 'ws-a', role: 'owner' }, () => {
      expect(currentWorkspaceId()).toBe('ws-a');
      expect(workspaceForWrite()).toBe('ws-a');
      expect(recordVisible('ws-a')).toBe(true);
      expect(recordVisible(undefined)).toBe(false);
      expect(recordVisible('ws-b')).toBe(false);
    });
  });

  it('treats legacy records as Default, not as every workspace', () => {
    runInWorkspace({ workspaceId: 'default', role: 'owner' }, () => {
      expect(recordVisible(undefined)).toBe(true);
      expect(recordVisible('default')).toBe(true);
    });
    runInWorkspace({ workspaceId: 'client-a', role: 'member' }, () => {
      expect(recordVisible(undefined)).toBe(false);
    });
  });

  it('survives async boundaries inside the context', async () => {
    await runInWorkspace({ workspaceId: 'ws-async', role: 'admin' }, async () => {
      await Promise.resolve();
      expect(currentWorkspaceId()).toBe('ws-async');
    });
  });
});
