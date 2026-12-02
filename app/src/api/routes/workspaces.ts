import type { FastifyInstance } from 'fastify';
import { env } from '../../config/env';
import { setCookie } from '../../lib/cookies';
import {
  clearWorkspaceCookie,
  getAuthUser,
  WORKSPACE_COOKIE_NAME,
} from '../middleware/requireAuth';
import {
  appendWorkspaceAudit,
  archiveWorkspace,
  countWorkspaceMembers,
  createWorkspace,
  getWorkspace,
  getWorkspaceMember,
  getWorkspaceUsage,
  listWorkspaceAudit,
  listUserMemberships,
  listUserWorkspaces,
  restoreWorkspace,
  setWorkspacePlan,
  updateWorkspace,
} from '../../domain/workspaceStore';
import {
  WORKSPACE_PLAN_TIERS,
  planFor,
  publicWorkspace,
  type WorkspaceBranding,
  type WorkspacePlanTier,
  type WorkspaceRecord,
} from '../../domain/workspace';
import { currentWorkspaceRole, runInWorkspace } from '../../domain/workspaceContext';
import { requirePlatformStaff } from '../middleware/requireAuth';
import { listConnections } from '../../domain/connectionStore';
import { listCampaigns } from '../../domain/campaignStore';
import { exportWorkspaceData, purgeWorkspaceData } from '../../domain/workspaceData';
import type { WorkspaceRole } from '../../domain/workspace';

function cookieSecure(): boolean {
  return (env.OAUTH_BASE_URL || '').startsWith('https://');
}

function setWorkspaceCookie(reply: Parameters<typeof setCookie>[0], workspaceId: string): void {
  setCookie(reply, WORKSPACE_COOKIE_NAME, workspaceId, {
    maxAgeSeconds: env.SESSION_TTL_DAYS * 86400,
    secure: cookieSecure(),
  });
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

function parseBranding(input: unknown): WorkspaceBranding | { error: string } {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const branding: WorkspaceBranding = {};
  if (raw.logoUrl !== undefined) {
    const logoUrl = cleanText(raw.logoUrl, 1000);
    if (logoUrl && !/^https?:\/\//i.test(logoUrl)) return { error: 'logoUrl must be an http(s) URL' };
    branding.logoUrl = logoUrl || undefined;
  }
  if (raw.accentColor !== undefined) {
    const accentColor = cleanText(raw.accentColor, 20);
    if (accentColor && !/^#[0-9a-f]{6}$/i.test(accentColor)) {
      return { error: 'accentColor must be a six-digit hex colour' };
    }
    branding.accentColor = accentColor || undefined;
  }
  if (raw.fromName !== undefined) branding.fromName = cleanText(raw.fromName, 120) || undefined;
  return branding;
}

async function membershipFor(userId: string, workspaceId: string) {
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) return null;
  const member = await getWorkspaceMember(workspaceId, userId);
  if (!member || member.status !== 'active' || workspace.status !== 'active') return null;
  return { workspace, member };
}

/** Archived workspaces cannot be entered, but owners still need to export, restore or purge them. */
async function membershipForAnyStatus(userId: string, workspaceId: string) {
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) return null;
  const member = await getWorkspaceMember(workspaceId, userId);
  if (!member || member.status !== 'active') return null;
  return { workspace, member };
}


function summaryFor(workspace: WorkspaceRecord, role: WorkspaceRole) {
  return publicWorkspace(workspace, role);
}

export async function workspaceRoutes(app: FastifyInstance): Promise<void> {
  /** The switcher: every workspace this user can enter, with their role in each. */
  app.get('/api/workspaces', async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const includeArchived = String((req.query as { includeArchived?: unknown }).includeArchived ?? '') === '1';
    return { workspaces: await listUserWorkspaces(user.id, includeArchived) };
  });

  app.post('/api/workspaces', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const body = (req.body || {}) as { name?: unknown; branding?: unknown };
    const activeRole = currentWorkspaceRole();
    if (activeRole && activeRole !== 'owner' && activeRole !== 'admin') {
      reply.code(403).send({ error: 'only a workspace owner or admin can create another workspace' });
      return;
    }
    if (!activeRole) {
      const memberships = await listUserMemberships(user.id);
      const legacyAllowed = user.role === 'owner' || user.role === 'admin';
      const membershipAllowed = memberships.some((m) => m.role === 'owner' || m.role === 'admin');
      if (!legacyAllowed && !membershipAllowed) {
        reply.code(403).send({ error: 'ask an agency owner or admin to create a workspace for you' });
        return;
      }
    }
    const name = cleanText(body.name, 120);
    if (!name) {
      reply.code(400).send({ error: 'workspace name is required' });
      return;
    }
    const branding = parseBranding(body.branding);
    if ('error' in branding) {
      reply.code(400).send({ error: branding.error });
      return;
    }
    const workspace = await createWorkspace({ name, ownerUserId: user.id, branding });
    setWorkspaceCookie(reply, workspace.id);
    return { ok: true, workspace: summaryFor(workspace, 'owner'), workspaces: await listUserWorkspaces(user.id) };
  });

  app.post('/api/workspaces/:id/switch', async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipFor(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    setWorkspaceCookie(reply, id);
    return { ok: true, workspace: summaryFor(found.workspace, found.member.role) };
  });

  app.get('/api/workspaces/:id', async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipFor(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    const activeWorkspaceId = (req as { workspace?: { workspaceId?: string } }).workspace?.workspaceId;
    return {
      workspace: summaryFor(found.workspace, found.member.role),
      usage: await getWorkspaceUsage(id),
      active: activeWorkspaceId === id,
    };
  });

  app.patch('/api/workspaces/:id', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipFor(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    if (found.member.role !== 'owner' && found.member.role !== 'admin') {
      reply.code(403).send({ error: 'insufficient role' });
      return;
    }

    const body = (req.body || {}) as { name?: unknown; branding?: unknown };
    const brandingRequested =
      body.branding && typeof body.branding === 'object'
        ? (body.branding as Record<string, unknown>)
        : undefined;
    const wantsCustomBranding = !!brandingRequested
      && (
        (brandingRequested.logoUrl !== undefined && cleanText(brandingRequested.logoUrl, 1000) !== '')
        || (brandingRequested.accentColor !== undefined && cleanText(brandingRequested.accentColor, 20) !== '')
      );
    if (wantsCustomBranding && !found.workspace.plan.limits.customBranding) {
      reply.code(403).send({
        error: `Custom logo and accent colour are not included in the ${found.workspace.plan.tier} plan.`,
      });
      return;
    }
    const patch: { name?: string; branding?: WorkspaceBranding } = {};
    if (body.name !== undefined) {
      const name = cleanText(body.name, 120);
      if (!name) {
        reply.code(400).send({ error: 'workspace name cannot be empty' });
        return;
      }
      patch.name = name;
    }
    if (body.branding !== undefined) {
      const branding = parseBranding(body.branding);
      if ('error' in branding) {
        reply.code(400).send({ error: branding.error });
        return;
      }
      patch.branding = branding;
    }
    const updated = await updateWorkspace(id, patch);
    if (!updated) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    await appendWorkspaceAudit(id, {
      at: Date.now(),
      actor: user.email,
      action: 'workspace_updated',
      detail: [patch.name ? `name:${patch.name}` : '', patch.branding ? 'branding' : ''].filter(Boolean).join(' '),
    });
    return { ok: true, workspace: summaryFor(updated, found.member.role) };
  });

  /** Manual commercial plans: only the agency user who owns billing may change them. */
  app.patch('/api/workspaces/:id/plan', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const workspace = await getWorkspace(id);
    if (!workspace) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    const canManage = workspace.billingOwnerId === user.id || (!workspace.billingOwnerId && workspace.createdBy === user.id);
    if (!canManage) {
      reply.code(403).send({ error: 'only the workspace billing owner can change the plan' });
      return;
    }
    const body = (req.body || {}) as { tier?: unknown; limits?: unknown };
    const tier = String(body.tier ?? '') as WorkspacePlanTier;
    if (!WORKSPACE_PLAN_TIERS.includes(tier)) {
      reply.code(400).send({ error: 'invalid plan tier' });
      return;
    }
    const limits = body.limits && typeof body.limits === 'object'
      ? (body.limits as Record<string, unknown>)
      : undefined;
    const allowedLimitKeys = new Set(Object.keys(planFor('trial').limits));
    const cleanLimits = limits
      ? Object.fromEntries(
          Object.entries(limits)
            .filter(([key]) => allowedLimitKeys.has(key))
            .map(([key, value]) => [
              key,
              typeof value === 'boolean' ? value : Math.max(0, Math.floor(Number(value) || 0)),
            ]),
        )
      : undefined;
    const updated = await setWorkspacePlan(id, tier, cleanLimits);
    if (!updated) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    await appendWorkspaceAudit(id, {
      at: Date.now(),
      actor: user.email,
      action: 'plan_changed',
      detail: tier,
    });
    return { ok: true, workspace: summaryFor(updated, 'owner') };
  });

  app.get('/api/workspaces/:id/usage', async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipFor(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    const counts = await runInWorkspace(
      { workspaceId: id, role: found.member.role, userId: user.id },
      async () => {
        const [connections, campaigns] = await Promise.all([listConnections(), listCampaigns()]);
        return {
          connections: connections.length,
          activeCampaigns: campaigns.filter((campaign) => campaign.status === 'active').length,
          members: await countWorkspaceMembers(id),
        };
      },
    );
    return {
      usage: await getWorkspaceUsage(id),
      counts,
      plan: found.workspace.plan,
      limits: found.workspace.plan.limits,
    };
  });

  app.get('/api/workspaces/:id/audit', async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipFor(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    if (found.member.role === 'member' || found.member.role === 'viewer') {
      reply.code(403).send({ error: 'insufficient role' });
      return;
    }
    return { audit: await listWorkspaceAudit(id), workspace: summaryFor(found.workspace, found.member.role) };
  });

  app.post('/api/workspaces/:id/archive', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipFor(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    if (found.member.role !== 'owner') {
      reply.code(403).send({ error: 'only a workspace owner can archive it' });
      return;
    }
    const archived = await archiveWorkspace(id);
    await appendWorkspaceAudit(id, {
      at: Date.now(),
      actor: user.email,
      action: 'workspace_archived',
    });
    return { ok: true, workspace: archived ? summaryFor(archived, found.member.role) : null };
  });

  app.post('/api/workspaces/:id/restore', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipForAnyStatus(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    if (found.member.role !== 'owner') {
      reply.code(403).send({ error: 'only a workspace owner can restore it' });
      return;
    }
    if (found.workspace.status !== 'archived') {
      reply.code(400).send({ error: 'this workspace is not archived' });
      return;
    }
    const restored = await restoreWorkspace(id);
    await appendWorkspaceAudit(id, {
      at: Date.now(),
      actor: user.email,
      action: 'workspace_restored',
    });
    return { ok: true, workspace: restored ? summaryFor(restored, found.member.role) : null };
  });

  /** Owner/admin JSON export. Credentials and invite links are removed by the collector. */
  app.get('/api/workspaces/:id/export', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipForAnyStatus(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    if (found.member.role !== 'owner' && found.member.role !== 'admin') {
      reply.code(403).send({ error: 'insufficient role' });
      return;
    }
    const data = await exportWorkspaceData(id);
    if (!data) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    await appendWorkspaceAudit(id, {
      at: Date.now(),
      actor: user.email,
      action: 'workspace_exported',
    });
    const filename = `${found.workspace.slug || 'workspace'}-export-${new Date().toISOString().slice(0, 10)}.json`;
    reply.header('Content-Type', 'application/json; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return data;
  });

  /** Hard purge. The workspace must be archived and its name re-typed by the owner. */
  app.delete('/api/workspaces/:id', { preHandler: requirePlatformStaff }, async (req, reply) => {
    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const id = (req.params as { id: string }).id;
    const found = await membershipForAnyStatus(user.id, id);
    if (!found) {
      reply.code(404).send({ error: 'workspace not found' });
      return;
    }
    if (found.member.role !== 'owner') {
      reply.code(403).send({ error: 'only a workspace owner can delete it' });
      return;
    }
    if (found.workspace.status !== 'archived') {
      reply.code(400).send({ error: 'archive this workspace before deleting it permanently' });
      return;
    }
    const confirmName = cleanText((req.body as { confirmName?: unknown } | undefined)?.confirmName, 120);
    if (confirmName !== found.workspace.name && confirmName !== found.workspace.slug) {
      reply.code(400).send({ error: 'type the workspace name exactly to confirm deletion' });
      return;
    }
    const report = await purgeWorkspaceData(id);
    const remaining = await listUserWorkspaces(user.id);
    const activeWorkspaceId = (req as { workspace?: { workspaceId?: string } }).workspace?.workspaceId;
    if (activeWorkspaceId === id || !remaining.length) clearWorkspaceCookie(reply);
    return { ok: true, report, workspaces: remaining };
  });
}

