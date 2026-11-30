import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignupRecord } from '../../src/domain/signup';
import type { UserRecord } from '../../src/domain/authStore';
import type { WorkspaceRecord } from '../../src/domain/workspace';

const mocks = vi.hoisted(() => ({
  createSignup: vi.fn(),
  saveSignupDelivery: vi.fn(),
  listSignupsForWorkspace: vi.fn(),
  getSignupByTokenHash: vi.fn(),
  claimSignup: vi.fn(),
  completeSignup: vi.fn(),
  releaseSignup: vi.fn(),
  acquireWorkspaceSignupLock: vi.fn(),
  releaseWorkspaceSignupLock: vi.fn(),
  getUserByEmail: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  pushAudit: vi.fn(),
  getWorkspaceMember: vi.fn(),
  listWorkspaceMembers: vi.fn(),
  addWorkspaceMember: vi.fn(),
  appendWorkspaceAudit: vi.fn(),
  getWorkspace: vi.fn(),
  sendSystemEmail: vi.fn(),
  runInWorkspace: vi.fn(),
}));

vi.mock('../../src/domain/signupStore', () => ({
  SIGNUP_RECORD_RETENTION_SECONDS: 30 * 24 * 60 * 60,
  createSignup: mocks.createSignup,
  saveSignupDelivery: mocks.saveSignupDelivery,
  listSignupsForWorkspace: mocks.listSignupsForWorkspace,
  getSignupByTokenHash: mocks.getSignupByTokenHash,
  claimSignup: mocks.claimSignup,
  completeSignup: mocks.completeSignup,
  releaseSignup: mocks.releaseSignup,
  acquireWorkspaceSignupLock: mocks.acquireWorkspaceSignupLock,
  releaseWorkspaceSignupLock: mocks.releaseWorkspaceSignupLock,
}));

vi.mock('../../src/domain/authStore', () => ({
  createUser: mocks.createUser,
  deleteUser: mocks.deleteUser,
  getUserByEmail: mocks.getUserByEmail,
  pushAudit: mocks.pushAudit,
}));

vi.mock('../../src/domain/workspaceStore', () => ({
  addWorkspaceMember: mocks.addWorkspaceMember,
  appendWorkspaceAudit: mocks.appendWorkspaceAudit,
  getWorkspace: mocks.getWorkspace,
  getWorkspaceMember: mocks.getWorkspaceMember,
  listWorkspaceMembers: mocks.listWorkspaceMembers,
}));

vi.mock('../../src/domain/systemEmail', () => ({ sendSystemEmail: mocks.sendSystemEmail }));
vi.mock('../../src/domain/workspaceContext', () => ({ runInWorkspace: mocks.runInWorkspace }));

import { acceptSignup, createSignupInvite } from '../../src/domain/signupService';
import { planFor } from '../../src/domain/workspace';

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

beforeEach(() => {
  vi.resetAllMocks();
  mocks.runInWorkspace.mockImplementation((_ctx: unknown, fn: () => unknown) => fn());
  mocks.getUserByEmail.mockResolvedValue(null);
  mocks.getWorkspaceMember.mockResolvedValue(null);
  mocks.listWorkspaceMembers.mockResolvedValue([]);
  mocks.listSignupsForWorkspace.mockResolvedValue([]);
  mocks.createSignup.mockResolvedValue({ record: signupRecord(), token: 'raw-token' });
  mocks.saveSignupDelivery.mockResolvedValue(undefined);
  mocks.sendSystemEmail.mockResolvedValue({ ok: true, via: 'ghl' });
  mocks.pushAudit.mockResolvedValue(undefined);
  mocks.appendWorkspaceAudit.mockResolvedValue(undefined);
  mocks.getSignupByTokenHash.mockResolvedValue(signupRecord());
  mocks.claimSignup.mockResolvedValue({ record: signupRecord(), claimId: 'claim-1' });
  mocks.completeSignup.mockResolvedValue(true);
  mocks.releaseSignup.mockResolvedValue(true);
  mocks.acquireWorkspaceSignupLock.mockResolvedValue('lock-1');
  mocks.releaseWorkspaceSignupLock.mockResolvedValue(undefined);
  mocks.createUser.mockResolvedValue(user());
  mocks.deleteUser.mockResolvedValue(undefined);
  mocks.addWorkspaceMember.mockResolvedValue(undefined);
  mocks.getWorkspace.mockResolvedValue(workspace());
});

const createInput = {
  workspace: workspace(),
  email: 'Jane@Example.com',
  name: 'Jane Doe',
  role: 'viewer' as const,
  expiresInHours: 72,
  createdBy: 'signup-webhook',
  sourceIp: '1.2.3.4',
  sendEmail: true,
};

describe('createSignupInvite', () => {
  it('creates a link and emails it through the workspace system email', async () => {
    const out = await createSignupInvite(createInput);

    expect(mocks.createSignup).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws-1',
        email: 'jane@example.com',
        role: 'viewer',
        expiresInHours: 72,
        createdBy: 'signup-webhook',
      }),
    );
    expect(mocks.sendSystemEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'jane@example.com',
        subject: 'Create your Acme Events account',
        source: 'vibesuite signup',
        webhookPayload: expect.objectContaining({
          type: 'signup_invite',
          workspaceId: 'ws-1',
          signupUrl: expect.stringContaining('/signup?token='),
        }),
      }),
    );
    expect(mocks.saveSignupDelivery).toHaveBeenCalledWith(
      'signup-1',
      expect.objectContaining({ ok: true, via: 'ghl' }),
    );
    expect(out.delivery).toEqual({ ok: true, via: 'ghl' });
    expect(out.signupUrl).toContain('/signup?token=');
    expect(mocks.pushAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'signup_created' }),
    );
  });

  it('can return the URL without sending email', async () => {
    const out = await createSignupInvite({ ...createInput, sendEmail: false });

    expect(mocks.sendSystemEmail).not.toHaveBeenCalled();
    expect(out.delivery).toEqual({ ok: false, via: 'none', detail: 'email not requested' });
    expect(out.signupUrl).toContain('/signup?token=');
  });

  it('rejects an existing member, an existing account and a full workspace', async () => {
    mocks.getUserByEmail.mockResolvedValueOnce(user());
    mocks.getWorkspaceMember.mockResolvedValueOnce({ role: 'viewer', status: 'active' });
    await expect(createSignupInvite(createInput)).rejects.toThrow('already a member');

    mocks.getUserByEmail.mockResolvedValueOnce(user());
    mocks.getWorkspaceMember.mockResolvedValueOnce(null);
    await expect(createSignupInvite(createInput)).rejects.toThrow('already exists');

    mocks.listWorkspaceMembers.mockResolvedValueOnce([{}, {}, {}, {}, {}]);
    await expect(createSignupInvite(createInput)).rejects.toThrow('can have 5 members');
  });

  it('reserves a slot for other pending signups, but not for the same email', async () => {
    mocks.listWorkspaceMembers.mockResolvedValue([{}, {}, {}]);
    mocks.listSignupsForWorkspace.mockResolvedValue([
      signupRecord({ id: 'other', emailLower: 'other@example.com' }),
      signupRecord({ id: 'same', emailLower: 'jane@example.com' }),
    ]);

    // Three members + one other pending = four of five. Counting the same email again would
    // incorrectly fill the workspace and reject this reissue.
    await expect(createSignupInvite(createInput)).resolves.toBeTruthy();
    expect(mocks.createSignup).toHaveBeenCalled();
  });

  it('counts other pending signups against the plan limit', async () => {
    mocks.listWorkspaceMembers.mockResolvedValue([{}, {}, {}, {}]);
    mocks.listSignupsForWorkspace.mockResolvedValue([
      signupRecord({ id: 'other', emailLower: 'other@example.com' }),
    ]);
    await expect(createSignupInvite(createInput)).rejects.toThrow('can have 5 members');
  });

  it('refuses owner/admin roles defensively and archived workspaces', async () => {
    await expect(
      createSignupInvite({ ...createInput, role: 'owner' as never }),
    ).rejects.toThrow('role must be viewer or member');
    await expect(
      createSignupInvite({ ...createInput, workspace: workspace({ status: 'archived' }) }),
    ).rejects.toThrow('not active');
  });
});

describe('acceptSignup', () => {
  const acceptInput = {
    token: 'raw-token',
    name: 'Jane Doe',
    password: 'a long enough password',
    confirmPassword: 'a long enough password',
  };

  it('creates the account and membership, then consumes the link', async () => {
    const out = await acceptSignup(acceptInput);

    expect(out.id).toBe('u-new');
    expect(mocks.claimSignup).toHaveBeenCalled();
    expect(mocks.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'jane@example.com',
        name: 'Jane Doe',
        role: 'viewer',
        passwordHash: expect.stringMatching(/^scrypt\$/),
      }),
    );
    expect(mocks.addWorkspaceMember).toHaveBeenCalledWith(
      'ws-1',
      'u-new',
      'viewer',
      'signup-webhook',
    );
    expect(mocks.completeSignup).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'signup-1' }),
      'claim-1',
      'u-new',
    );
    expect(mocks.releaseWorkspaceSignupLock).toHaveBeenCalledWith('ws-1', 'lock-1');
    expect(mocks.pushAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'signup_accepted' }),
    );
  });

  it('checks the confirmation and password policy before claiming', async () => {
    await expect(
      acceptSignup({ ...acceptInput, confirmPassword: 'different password' }),
    ).rejects.toThrow('do not match');
    expect(mocks.getSignupByTokenHash).not.toHaveBeenCalled();

    await expect(
      acceptSignup({ ...acceptInput, password: 'short', confirmPassword: 'short' }),
    ).rejects.toThrow('12 characters');
    expect(mocks.claimSignup).not.toHaveBeenCalled();
  });

  it('refuses accepted, revoked and expired links', async () => {
    mocks.getSignupByTokenHash.mockResolvedValueOnce(signupRecord({ status: 'accepted' }));
    await expect(acceptSignup(acceptInput)).rejects.toThrow('already been used');

    mocks.getSignupByTokenHash.mockResolvedValueOnce(signupRecord({ status: 'revoked' }));
    await expect(acceptSignup(acceptInput)).rejects.toThrow('no longer valid');

    mocks.getSignupByTokenHash.mockResolvedValueOnce(
      signupRecord({ status: 'pending', expiresAt: Date.now() - 1 }),
    );
    await expect(acceptSignup(acceptInput)).rejects.toThrow('expired');
  });

  it('maps a lost claim race to a useful message', async () => {
    mocks.claimSignup.mockResolvedValueOnce({ error: 'used' });
    await expect(acceptSignup(acceptInput)).rejects.toThrow('already been used');
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('releases the claim and lock when user creation fails', async () => {
    mocks.createUser.mockRejectedValueOnce(new Error('redis down'));

    await expect(acceptSignup(acceptInput)).rejects.toThrow('could not create the account');
    expect(mocks.releaseSignup).toHaveBeenCalledWith(expect.any(Object), 'claim-1');
    expect(mocks.releaseWorkspaceSignupLock).toHaveBeenCalledWith('ws-1', 'lock-1');
    expect(mocks.completeSignup).not.toHaveBeenCalled();
  });

  it('deletes a partially created user when membership fails', async () => {
    mocks.addWorkspaceMember.mockRejectedValueOnce(new Error('workspace gone'));

    await expect(acceptSignup(acceptInput)).rejects.toThrow('could not create the account');
    expect(mocks.deleteUser).toHaveBeenCalledWith('u-new');
    expect(mocks.releaseSignup).toHaveBeenCalled();
  });

  it('refuses to fill a workspace beyond its member limit', async () => {
    mocks.listWorkspaceMembers.mockResolvedValueOnce([{}, {}, {}, {}, {}]);
    await expect(acceptSignup(acceptInput)).rejects.toThrow('workspace is full');
    expect(mocks.claimSignup).not.toHaveBeenCalled();
  });
});
