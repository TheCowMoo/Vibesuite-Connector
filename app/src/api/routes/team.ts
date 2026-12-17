import { outboundUrlProblem, postToUserUrl } from '../../lib/outboundUrl';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { env } from '../../config/env';
import {
  getUser,
  publicUser,
  type UserRecord,
  type UserRole,
  type UserStatus,
} from '../../domain/authStore';
import {
  createAdminPasswordReset,
  createTeamInvite,
  listTeamInvites,
  resendInvite,
  revokeInvite,
  revokeUserSessions,
} from '../../domain/auth';
import {
  addWorkspaceMember,
  countWorkspaceOwners,
  getWorkspace,
  getWorkspaceMember,
  listWorkspaceAudit,
  listWorkspaceMembers,
  removeWorkspaceMember,
  setWorkspaceMemberStatus,
} from '../../domain/workspaceStore';
import { canAssignRole, canManageUser, roleDeniedMessage } from '../../domain/userRoles';
import { getTeamSettings, saveTeamSettings, resolveInviteWebhookUrl } from '../../domain/teamSettings';
import {
  getSystemEmailSettings,
  saveSystemEmailSettings,
  resolveSystemEmailSettings,
  publicSystemEmailSettings,
  systemEmailConfigured,
  type SystemEmailSettings,
} from '../../domain/systemEmailSettings';
import { DEFAULT_INVITE_TEMPLATE, INVITE_PLACEHOLDERS, renderInviteEmail, validateInviteTemplate } from '../../domain/inviteEmail';
import { sendSystemEmail } from '../../domain/systemEmail';
import { digestRecipients, getDigestSettings, saveDigestSettings, sendDigest } from '../../domain/weeklyDigestRun';
import { parseDigestSettings } from '../../domain/weeklyDigest';
import { getAuthUser, getRequestWorkspace, requirePlatformStaff, requireRole, userIsPlatformStaff } from '../middleware/requireAuth';
import type { WorkspaceRole } from '../../domain/workspace';

const ROLES: UserRole[] = ['owner', 'admin', 'member', 'viewer'];

function describeErr(err: unknown): string {
  const e = err as { response?: { status?: number; data?: unknown }; message?: string };
  return e?.response?.status
    ? `${e.response.status} ${JSON.stringify(e.response.data).slice(0, 200)}`
    : e?.message || 'unknown error';
}

/**
 * With auth off there is no signed-in user; team management still has to work. Treat that mode as an
 * owner, exactly as the rest of the panel does (all routes are open). With auth on, a missing user is a
 * real 401 rather than an accidental privilege escalation.
 */
function actingUser(req: FastifyRequest): UserRecord | null {
  const user = getAuthUser(req);
  if (user) {
    const workspaceRole = getRequestWorkspace(req).role;
    return { ...user, role: workspaceRole };
  }
  if (env.AUTH_ENABLED) return null;
  return {
    id: 'system',
    email: 'system',
    emailLower: 'system',
    name: 'System',
    role: 'owner',
    status: 'active',
    passwordHash: '',
    createdAt: 0,
  };
}

export async function teamRoutes(app: FastifyInstance): Promise<void> {
  const guard = { preHandler: requireRole('owner', 'admin') };
  // System email and the backup invite webhook are platform settings: your team only.
  const staffGuard = { preHandler: [requireRole('owner', 'admin'), requirePlatformStaff] };
  const baseUrl = (): string => env.OAUTH_BASE_URL;

  app.get('/api/team', guard, async (req, reply) => {
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const members = await listWorkspaceMembers(workspaceId);
    const users = (
      await Promise.all(
        members.map(async (member) => {
          const user = await getUser(member.userId);
          if (!user) return null;
          return {
            ...publicUser(user),
            role: member.role,
            status: member.status === 'active' ? user.status : ('disabled' as const),
          };
        }),
      )
    ).filter((user): user is NonNullable<typeof user> => user !== null);
    const invites = await listTeamInvites(baseUrl(), actor.role, workspaceId);
    const settings = await getTeamSettings();
    return {
      users,
      invites: invites
        .filter((i) => !i.acceptedAt && i.expiresAt > Date.now())
        .map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role,
          invitedBy: i.invitedBy,
          createdAt: i.createdAt,
          expiresAt: i.expiresAt,
          inviteUrl: i.inviteUrl,
        })),
      // The backup invite webhook is a platform setting; clients never see its URL.
      settings: userIsPlatformStaff(getAuthUser(req))
        ? { inviteWebhookUrl: settings.inviteWebhookUrl || env.TEAM_INVITE_WEBHOOK_URL || '' }
        : {},
      audit: await listWorkspaceAudit(workspaceId, 50),
    };
  });

  app.post('/api/team/invites', guard, async (req, reply) => {
    const b = req.body as { email?: string; role?: UserRole; name?: string };
    if (!b.email || !b.role || !ROLES.includes(b.role)) {
      reply.code(400).send({ error: 'email and a valid role are required' });
      return;
    }
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    try {
      const workspace = await getWorkspace(getRequestWorkspace(req).workspaceId);
      if (!workspace) {
        reply.code(404).send({ error: 'workspace not found' });
        return;
      }
      const members = await listWorkspaceMembers(workspace.id);
      if (members.length >= workspace.plan.limits.maxMembers) {
        reply.code(403).send({
          error: `This workspace can have ${workspace.plan.limits.maxMembers} members on the ${workspace.plan.tier} plan.`,
        });
        return;
      }
      const out = await createTeamInvite({
        email: b.email,
        role: b.role,
        name: b.name,
        invitedBy: actor.email,
        actorRole: actor.role,
        baseUrl: baseUrl(),
        workspaceId: getRequestWorkspace(req).workspaceId,
      });
      return {
        ok: true,
        invite: { id: out.invite.id, email: out.invite.email, role: out.invite.role, expiresAt: out.invite.expiresAt },
        inviteUrl: out.inviteUrl,
        addedExisting: !!out.addedExisting,
        webhook: out.webhook,
      };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/team/invites/:id/resend', guard, async (req, reply) => {
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    try {
      const out = await resendInvite(
        (req.params as { id: string }).id,
        baseUrl(),
        actor,
        getRequestWorkspace(req).workspaceId,
      );
      if (!out) {
        reply.code(404).send({ error: 'invite not found' });
        return;
      }
      return { ok: true, inviteUrl: out.inviteUrl, webhook: out.webhook };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/team/invites/:id', guard, async (req, reply) => {
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    try {
      const removed = await revokeInvite(
        (req.params as { id: string }).id,
        actor,
        getRequestWorkspace(req).workspaceId,
      );
      if (!removed) {
        reply.code(404).send({ error: 'invite not found' });
        return;
      }
      return { ok: true };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/team/users/:id', guard, async (req, reply) => {
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const id = (req.params as { id: string }).id;
    const b = req.body as { role?: UserRole; status?: UserStatus };
    const target = await getWorkspaceMember(workspaceId, id);
    if (!target) {
      reply.code(404).send({ error: 'member not found' });
      return;
    }
    if (id === actor.id) {
      reply.code(400).send({ error: 'use the account menu to manage your own account' });
      return;
    }
    if (!canManageUser(actor.role, target.role)) {
      reply.code(403).send({ error: roleDeniedMessage(actor.role) });
      return;
    }
    try {
      if (b.role) {
        if (!ROLES.includes(b.role)) {
          reply.code(400).send({ error: 'invalid role' });
          return;
        }
        if (!canAssignRole(actor.role, b.role)) {
          reply.code(403).send({ error: roleDeniedMessage(actor.role) });
          return;
        }
        if (target.role === 'owner' && b.role !== 'owner' && (await countWorkspaceOwners(workspaceId)) <= 1) {
          reply.code(400).send({ error: 'a workspace must keep at least one owner' });
          return;
        }
        await addWorkspaceMember(workspaceId, id, b.role, actor.email);
      }
      if (b.status) {
        if (b.status !== 'active' && b.status !== 'disabled') {
          reply.code(400).send({ error: 'invalid status' });
          return;
        }
        if (b.status === 'disabled' && target.role === 'owner' && (await countWorkspaceOwners(workspaceId)) <= 1) {
          reply.code(400).send({ error: 'a workspace must keep at least one active owner' });
          return;
        }
        await setWorkspaceMemberStatus(workspaceId, id, b.status);
      }
      return { ok: true };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/team/users/:id', guard, async (req, reply) => {
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const id = (req.params as { id: string }).id;
    const target = await getWorkspaceMember(workspaceId, id);
    if (!target) {
      reply.code(404).send({ error: 'member not found' });
      return;
    }
    if (id === actor.id) {
      reply.code(400).send({ error: 'use the account menu to manage your own account' });
      return;
    }
    if (!canManageUser(actor.role, target.role)) {
      reply.code(403).send({ error: roleDeniedMessage(actor.role) });
      return;
    }
    if (target.role === 'owner' && (await countWorkspaceOwners(workspaceId)) <= 1) {
      reply.code(400).send({ error: 'a workspace must keep at least one owner' });
      return;
    }
    await removeWorkspaceMember(workspaceId, id);
    return { ok: true };
  });

  app.post('/api/team/users/:id/password-reset', guard, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const b = (req.body || {}) as { sendEmail?: boolean };
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const targetId = (req.params as { id: string }).id;
    const target = await getWorkspaceMember(workspaceId, targetId);
    if (!target) {
      reply.code(404).send({ error: 'member not found' });
      return;
    }
    try {
      const out = await createAdminPasswordReset(
        actor,
        targetId,
        baseUrl(),
        b.sendEmail !== false,
        target.role,
      );
      return { ok: true, ...out };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/team/users/:id/sessions/revoke', guard, async (req, reply) => {
    const actor = actingUser(req);
    if (!actor) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const targetId = (req.params as { id: string }).id;
    const target = await getWorkspaceMember(workspaceId, targetId);
    if (!target) {
      reply.code(404).send({ error: 'member not found' });
      return;
    }
    try {
      await revokeUserSessions(actor, targetId, target.role);
      return { ok: true };
    } catch (err) {
      reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/team/settings', staffGuard, async () => {
    const s = await getTeamSettings();
    return { inviteWebhookUrl: s.inviteWebhookUrl || '', envDefault: env.TEAM_INVITE_WEBHOOK_URL || '' };
  });

  app.put('/api/team/settings', staffGuard, async (req, reply) => {
    const b = req.body as { inviteWebhookUrl?: string };
    const url = (b.inviteWebhookUrl ?? '').trim();
    const urlProblem = url ? outboundUrlProblem(url) : null;
    if (urlProblem) {
      reply.code(400).send({ error: `webhook URL cannot be used: ${urlProblem}` });
      return;
    }
    await saveTeamSettings({ inviteWebhookUrl: url || undefined });
    return { ok: true, inviteWebhookUrl: url };
  });

  /* ---- System email (GoHighLevel) ----
   * Platform email only: team invites and account notices. Calendar invitations are never sent
   * from here — those go out through each connection's own Google account. */

  const sampleVars = () => ({
    name: 'Alex Example',
    email: 'alex@example.com',
    role: 'member',
    invitedBy: 'Vibesuite',
    expiresAt: '5 Nov 2026',
    inviteUrl: `${baseUrl().replace(/\/$/, '')}/invite?token=PREVIEW`,
  });

  const currentTemplate = (s: { subjectTemplate?: string; bodyTemplate?: string }) => ({
    subject: s.subjectTemplate || DEFAULT_INVITE_TEMPLATE.subject,
    body: s.bodyTemplate || DEFAULT_INVITE_TEMPLATE.body,
  });

  app.get('/api/team/system-email', staffGuard, async () => {
    const resolved = await resolveSystemEmailSettings();
    return {
      configured: systemEmailConfigured(resolved),
      fromEmail: resolved.fromEmail,
      fromName: resolved.fromName,
      ...publicSystemEmailSettings(resolved),
      defaults: DEFAULT_INVITE_TEMPLATE,
      template: currentTemplate(resolved),
      placeholders: INVITE_PLACEHOLDERS,
    };
  });

  app.put('/api/team/system-email', staffGuard, async (req, reply) => {
    const b = req.body as Partial<SystemEmailSettings> & { clearToken?: boolean };
    const existing = await getSystemEmailSettings();

    // Blank token keeps the stored one, so re-saving the form never wipes a credential.
    const apiToken = b.clearToken ? undefined : (b.apiToken || '').trim() || existing.apiToken;
    const locationId = ((b.locationId ?? existing.locationId) || '').trim() || undefined;
    const fromEmail = ((b.fromEmail ?? existing.fromEmail) || '').trim() || undefined;
    const fromName = ((b.fromName ?? existing.fromName) || '').trim() || undefined;

    if (fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
      reply.code(400).send({ error: 'The from address does not look like an email address.' });
      return;
    }
    // Half-configured is the failure mode that looks like nothing happened, so refuse it.
    if (Boolean(apiToken) !== Boolean(locationId)) {
      reply.code(400).send({ error: 'The API token and Location ID must be set together.' });
      return;
    }

    const subjectTemplate = typeof b.subjectTemplate === 'string' ? b.subjectTemplate.trim() || undefined : existing.subjectTemplate;
    const bodyTemplate = typeof b.bodyTemplate === 'string' ? b.bodyTemplate || undefined : existing.bodyTemplate;

    const problems = validateInviteTemplate(currentTemplate({ subjectTemplate, bodyTemplate }));
    if (problems.length) {
      reply.code(400).send({ error: problems.map((p) => p.message).join(' '), problems });
      return;
    }

    const next: SystemEmailSettings = { apiToken, locationId, fromEmail, fromName, subjectTemplate, bodyTemplate };
    await saveSystemEmailSettings(next);

    const resolved = await resolveSystemEmailSettings();
    return {
      ok: true,
      configured: systemEmailConfigured(resolved),
      ...publicSystemEmailSettings(next),
      fromEmail: resolved.fromEmail,
      fromName: resolved.fromName,
      template: currentTemplate(resolved),
    };
  });

  /** Render the saved (or in-editor) template with sample values. */
  app.post('/api/team/system-email/preview', staffGuard, async (req) => {
    const b = (req.body || {}) as { subjectTemplate?: string; bodyTemplate?: string };
    const stored = await getSystemEmailSettings();
    const rendered = renderInviteEmail(
      currentTemplate({
        subjectTemplate: b.subjectTemplate ?? stored.subjectTemplate,
        bodyTemplate: b.bodyTemplate ?? stored.bodyTemplate,
      }),
      sampleVars(),
    );
    return { subject: rendered.subject, html: rendered.html, text: rendered.text };
  });

  /** Send the rendered template to the signed-in admin, proving connection and template at once. */
  app.post('/api/team/system-email/test', staffGuard, async (req, reply) => {
    const me = getAuthUser(req);
    if (!me?.email) {
      reply.code(400).send({ error: 'no signed-in address to send the test to' });
      return;
    }

    const resolved = await resolveSystemEmailSettings();
    const rendered = renderInviteEmail(currentTemplate(resolved), { ...sampleVars(), email: me.email });
    const res = await sendSystemEmail({
      to: me.email,
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
    });
    return { ...res, to: me.email };
  });

  app.post('/api/team/settings/test', staffGuard, async () => {
    const url = await resolveInviteWebhookUrl();
    if (!url) return { ok: false, detail: 'no invite webhook configured' };
    try {
      await postToUserUrl(
        url,
        {
          type: 'team_invite_test',
          subject: 'Vibesuite invite webhook test',
          inviteUrl: `${baseUrl().replace(/\/$/, '')}/invite?token=TEST`,
          timestamp: new Date().toISOString(),
        },
        { timeout: 15000 }
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, detail: describeErr(err) };
    }
  });

  /* ---- Weekly results email ---- */

  app.get('/api/team/digest', guard, async (req) => {
    const settings = await getDigestSettings();
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const recipients = await digestRecipients(workspaceId, settings.includeAdmins);
    return { settings, recipients: recipients.map((r) => r.email) };
  });

  app.put('/api/team/digest', guard, async (req, reply) => {
    const parsed = parseDigestSettings(req.body, await getDigestSettings());
    if (!parsed.ok) {
      reply.code(400).send({ error: parsed.error, details: { [parsed.field]: [parsed.error] } });
      return;
    }
    await saveDigestSettings(parsed.value);
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const recipients = await digestRecipients(workspaceId, parsed.value.includeAdmins);
    return { ok: true, settings: parsed.value, recipients: recipients.map((r) => r.email) };
  });

  /** Send this week's email to the signed-in admin only, so they can see what clients get. */
  app.post('/api/team/digest/test', guard, async (req, reply) => {
    const me = getAuthUser(req);
    if (!me?.email) {
      reply.code(400).send({ error: 'no signed-in address to send the test to' });
      return;
    }
    const res = await sendDigest([{ email: me.email, name: me.name }]);
    return { ok: res.sent === 1, to: me.email, detail: res.failures[0]?.detail };
  });
}
