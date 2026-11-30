import { env } from '../config/env';
import { logger } from '../lib/logger';
import { hashPassword } from '../lib/passwords';
import { sha256 } from '../lib/tokens';
import {
  SignupError,
  formatSignupExpiry,
  signupUrlFor,
  type SignupMetadata,
  type SignupRecord,
  type SignupRole,
} from './signup';
import {
  acquireWorkspaceSignupLock,
  claimSignup,
  completeSignup,
  createSignup,
  getSignupByTokenHash,
  listSignupsForWorkspace,
  releaseSignup,
  releaseWorkspaceSignupLock,
  saveSignupDelivery,
  type SignupClaimFailure,
} from './signupStore';
import {
  createUser,
  deleteUser,
  getUserByEmail,
  pushAudit,
  type UserRecord,
} from './authStore';
import {
  addWorkspaceMember,
  appendWorkspaceAudit,
  getWorkspace,
  getWorkspaceMember,
  listWorkspaceMembers,
} from './workspaceStore';
import { runInWorkspace } from './workspaceContext';
import { sendSystemEmail, type SystemEmailResult } from './systemEmail';
import { renderSignupEmail } from './signupEmail';
import type { WorkspaceRecord } from './workspace';
import { passwordProblems } from './passwordPolicy';

export interface CreateSignupInviteInput {
  workspace: WorkspaceRecord;
  email: string;
  name?: string;
  role: SignupRole;
  expiresInHours: number;
  metadata?: SignupMetadata;
  createdBy: string;
  sourceIp?: string;
  sendEmail: boolean;
}

export interface CreateSignupInviteResult {
  record: SignupRecord;
  token: string;
  signupUrl: string;
  delivery: SystemEmailResult;
}

function deliveryDetail(error: unknown): string {
  const message = (error as Error)?.message || 'email delivery failed';
  return message.slice(0, 300);
}

/** The route sanitises this too; repeat it so direct callers cannot store control characters. */
function cleanName(value: string | undefined): string | undefined {
  const name = String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return name || undefined;
}

/**
 * Issue one link. The caller must already have authenticated the webhook and resolved a workspace;
 * this function owns the business rules that must hold for every signup, webhook or otherwise.
 */
export async function createSignupInvite(
  input: CreateSignupInviteInput,
): Promise<CreateSignupInviteResult> {
  if (input.role !== 'viewer' && input.role !== 'member') {
    throw new SignupError(400, 'role must be viewer or member', 'invalid_role');
  }
  if (input.workspace.status !== 'active') {
    throw new SignupError(410, 'that workspace is not active', 'workspace_unavailable');
  }

  const emailLower = input.email.trim().toLowerCase();
  const existingUser = await getUserByEmail(emailLower);
  if (existingUser) {
    const member = await getWorkspaceMember(input.workspace.id, existingUser.id);
    if (member && member.status === 'active') {
      throw new SignupError(409, 'that person is already a member of this workspace', 'already_member');
    }
    throw new SignupError(
      409,
      'an account with that email already exists — ask them to sign in instead',
      'account_exists',
    );
  }

  const now = Date.now();
  const members = await listWorkspaceMembers(input.workspace.id);
  const otherPending = (await listSignupsForWorkspace(input.workspace.id)).filter(
    (signup) =>
      signup.status === 'pending' &&
      signup.expiresAt > now &&
      signup.emailLower !== emailLower,
  );
  if (members.length + otherPending.length >= input.workspace.plan.limits.maxMembers) {
    throw new SignupError(
      403,
      `this workspace can have ${input.workspace.plan.limits.maxMembers} members on the ${input.workspace.plan.tier} plan`,
      'workspace_full',
    );
  }

  const { record, token } = await createSignup({
    workspaceId: input.workspace.id,
    email: emailLower,
    name: cleanName(input.name),
    role: input.role,
    createdBy: input.createdBy,
    expiresInHours: input.expiresInHours,
    sourceIp: input.sourceIp,
    metadata: input.metadata,
  });

  const signupUrl = signupUrlFor(token, env.OAUTH_BASE_URL);
  const rendered = renderSignupEmail({
    name: record.name,
    email: record.email,
    workspaceName: input.workspace.name,
    signupUrl,
    expiresAt: formatSignupExpiry(record.expiresAt),
  });

  let delivery: SystemEmailResult = {
    ok: false,
    via: 'none',
    detail: 'email not requested',
  };

  if (input.sendEmail) {
    try {
      delivery = await runInWorkspace(
        { workspaceId: input.workspace.id, role: 'owner', userId: 'system' },
        () =>
          sendSystemEmail({
            to: record.email,
            name: record.name,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            source: 'vibesuite signup',
            webhookPayload: {
              type: 'signup_invite',
              workspace: input.workspace.name,
              workspaceId: input.workspace.id,
              email: record.email,
              name: record.name ?? null,
              role: record.role,
              signupUrl,
              expiresAt: new Date(record.expiresAt).toISOString(),
              subject: rendered.subject,
              timestamp: new Date().toISOString(),
            },
          }),
      );
    } catch (err) {
      delivery = { ok: false, via: 'none', detail: deliveryDetail(err) };
    }

    try {
      await saveSignupDelivery(record.id, delivery);
    } catch (err) {
      // The link and email already exist; losing delivery bookkeeping must not fail the webhook.
      logger.warn({ signupId: record.id, err: (err as Error).message }, 'signup delivery facts not saved');
    }

    if (!delivery.ok) {
      logger.warn({ signupId: record.id, delivery }, 'signup email could not be delivered');
    }
  }

  try {
    await pushAudit({
      at: Date.now(),
      actor: input.createdBy,
      action: 'signup_created',
      detail: `${emailLower}:${input.workspace.name}`,
    });
    await appendWorkspaceAudit(input.workspace.id, {
      at: Date.now(),
      actor: input.createdBy,
      action: 'signup_created',
      detail: `${emailLower}:${record.role}`,
    });
  } catch (err) {
    logger.warn({ signupId: record.id, err: (err as Error).message }, 'signup audit write failed');
  }

  return { record, token, signupUrl, delivery };
}

async function releaseClaimQuietly(record: SignupRecord, claimId: string): Promise<void> {
  try {
    await releaseSignup(record, claimId);
  } catch (err) {
    logger.error(
      { signupId: record.id, err: (err as Error).message },
      'failed to release a signup claim',
    );
  }
}

async function releaseLockQuietly(workspaceId: string, lockToken: string): Promise<void> {
  try {
    await releaseWorkspaceSignupLock(workspaceId, lockToken);
  } catch (err) {
    logger.warn(
      { workspaceId, err: (err as Error).message },
      'failed to release the signup workspace lock; it will expire on its own',
    );
  }
}

function claimError(code?: SignupClaimFailure): SignupError {
  switch (code) {
    case 'used':
      return new SignupError(410, 'this signup link has already been used', 'used');
    case 'expired':
      return new SignupError(410, 'this signup link has expired', 'expired');
    case 'processing':
      return new SignupError(
        409,
        'this signup link is already being used — try again in a moment',
        'processing',
      );
    case 'email_exists':
      return new SignupError(
        409,
        'an account with that email already exists — sign in instead',
        'account_exists',
      );
    default:
      return new SignupError(410, 'this signup link is invalid or has expired', 'invalid');
  }
}

export interface AcceptSignupInput {
  token: string;
  name?: string;
  password: string;
  confirmPassword: string;
}

/**
 * Consume a signup link and create the account.
 *
 * The link is read first only to give the caller useful password/expiry feedback. The atomic claim
 * happens after those cheap checks, so two simultaneous submissions can never both create an
 * account. If provisioning fails, the claim is released and the password can be corrected.
 */
export async function acceptSignup(input: AcceptSignupInput): Promise<UserRecord> {
  const token = String(input.token || '').trim();
  if (!token) throw new SignupError(400, 'the signup link is missing', 'invalid_token');
  if (typeof input.password !== 'string' || typeof input.confirmPassword !== 'string') {
    throw new SignupError(400, 'password and confirmPassword are required', 'password_required');
  }
  if (input.password !== input.confirmPassword) {
    throw new SignupError(400, 'the two passwords do not match', 'password_mismatch');
  }

  const tokenHash = sha256(token);
  const current = await getSignupByTokenHash(tokenHash);
  if (!current) {
    throw new SignupError(410, 'this signup link is invalid or has expired', 'invalid');
  }
  if (current.status === 'accepted') {
    throw new SignupError(410, 'this signup link has already been used', 'used');
  }
  if (current.status === 'revoked') {
    throw new SignupError(410, 'this signup link is no longer valid', 'used');
  }
  if (current.status === 'expired' || current.expiresAt < Date.now()) {
    throw new SignupError(410, 'this signup link has expired', 'expired');
  }

  const name = cleanName(input.name);
  const displayName = name || current.name || current.email;
  const problem = passwordProblems(input.password, {
    email: current.email,
    name: displayName,
  })[0];
  if (problem) throw new SignupError(400, problem, 'weak_password');

  const workspace = await getWorkspace(current.workspaceId);
  if (!workspace || workspace.status !== 'active') {
    throw new SignupError(410, 'that workspace is no longer available', 'workspace_unavailable');
  }
  if ((await listWorkspaceMembers(workspace.id)).length >= workspace.plan.limits.maxMembers) {
    throw new SignupError(
      403,
      'this workspace is full — ask the owner to upgrade the plan',
      'workspace_full',
    );
  }

  const claimed = await claimSignup(tokenHash);
  if (claimed.error || !claimed.record || !claimed.claimId) {
    throw claimError(claimed.error);
  }
  const record = claimed.record;
  const claimId = claimed.claimId;

  const lockToken = await acquireWorkspaceSignupLock(record.workspaceId);
  if (!lockToken) {
    await releaseClaimQuietly(record, claimId);
    throw new SignupError(409, 'the workspace is busy — try again in a moment', 'busy');
  }

  let user: UserRecord | null = null;
  let provisioned = false;

  try {
    const freshWorkspace = await getWorkspace(record.workspaceId);
    if (!freshWorkspace || freshWorkspace.status !== 'active') {
      throw new SignupError(410, 'that workspace is no longer available', 'workspace_unavailable');
    }
    const freshMembers = await listWorkspaceMembers(record.workspaceId);
    if (freshMembers.length >= freshWorkspace.plan.limits.maxMembers) {
      throw new SignupError(
        403,
        'this workspace is full — ask the owner to upgrade the plan',
        'workspace_full',
      );
    }
    if (await getUserByEmail(record.emailLower)) {
      throw new SignupError(
        409,
        'an account with that email already exists — sign in instead',
        'account_exists',
      );
    }

    user = await createUser({
      email: record.email,
      name: displayName,
      role: record.role,
      status: 'active',
      passwordHash: hashPassword(input.password),
      createdBy: record.createdBy,
    });
    await addWorkspaceMember(record.workspaceId, user.id, record.role, record.createdBy);
    provisioned = true;
  } catch (err) {
    if (user) {
      try {
        await deleteUser(user.id);
      } catch (cleanupErr) {
        logger.error(
          { userId: user.id, err: (cleanupErr as Error).message },
          'failed to clean up a partially created signup user',
        );
      }
    }
    await releaseClaimQuietly(record, claimId);
    if (err instanceof SignupError) throw err;
    throw new SignupError(500, 'could not create the account — try again', 'create_failed');
  } finally {
    if (!provisioned) await releaseLockQuietly(record.workspaceId, lockToken);
  }

  if (!user) {
    // Defensive: the only successful path above always assigns this.
    await releaseLockQuietly(record.workspaceId, lockToken);
    throw new SignupError(500, 'could not create the account — try again', 'create_failed');
  }

  // From here the account exists. A bookkeeping failure must not roll it back.
  try {
    const completed = await completeSignup(record, claimId, user.id);
    if (!completed) {
      logger.warn(
        { signupId: record.id },
        'signup was created but the link could not be marked accepted',
      );
    }
  } catch (err) {
    logger.error(
      { signupId: record.id, err: (err as Error).message },
      'failed to mark a signup link accepted',
    );
  }

  await releaseLockQuietly(record.workspaceId, lockToken);

  try {
    await pushAudit({
      at: Date.now(),
      actor: user.email,
      action: 'signup_accepted',
      detail: `${record.emailLower}:${record.role}`,
    });
    await appendWorkspaceAudit(record.workspaceId, {
      at: Date.now(),
      actor: user.email,
      action: 'signup_accepted',
      detail: record.role,
    });
  } catch (err) {
    logger.warn({ signupId: record.id, err: (err as Error).message }, 'signup audit write failed');
  }

  return user;
}

