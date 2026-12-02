import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../../config/env';
import { isPublicPath } from '../../lib/authPaths';
import { isPlatformStaff, parseStaffEmails } from '../../lib/platformStaff';
import { readCookie, setCookie } from '../../lib/cookies';
import { resolveSession } from '../../domain/auth';
import type { UserRecord, UserRole } from '../../domain/authStore';
import {
  DEFAULT_WORKSPACE_ID,
  type WorkspaceRole,
} from '../../domain/workspace';
import { ensureUserWorkspace, getWorkspace, listUserMemberships } from '../../domain/workspaceStore';
import {
  runInWorkspace,
  type ActiveWorkspace,
} from '../../domain/workspaceContext';

export const WORKSPACE_COOKIE_NAME = 'vibesuite_workspace';

export interface AuthedRequest extends FastifyRequest {
  user?: UserRecord;
  workspace?: ActiveWorkspace;
}

export function getAuthUser(req: FastifyRequest): UserRecord | undefined {
  return (req as AuthedRequest).user;
}

function systemWorkspace(): ActiveWorkspace {
  return { workspaceId: DEFAULT_WORKSPACE_ID, role: 'owner', userId: 'system' };
}

/** Server-derived workspace for the current request. Never read this from a body/query. */
export function getRequestWorkspace(req: FastifyRequest): ActiveWorkspace {
  const context = (req as AuthedRequest).workspace;
  if (context) return context;
  if (!env.AUTH_ENABLED) return systemWorkspace();
  throw new Error('workspace context missing');
}

async function resolveActiveWorkspace(
  req: FastifyRequest,
  reply: FastifyReply,
  user: UserRecord,
): Promise<ActiveWorkspace | undefined> {
  let memberships = await listUserMemberships(user.id);
  if (!memberships.length) {
    const joined = await ensureUserWorkspace(user);
    if (joined) memberships = [joined];
  }

  const cookieWorkspace = readCookie(req, WORKSPACE_COOKIE_NAME);
  const preferred = memberships.find((membership) => membership.workspaceId === cookieWorkspace);
  const ordered = preferred
    ? [preferred, ...memberships.filter((membership) => membership !== preferred)]
    : memberships;

  for (const membership of ordered) {
    const workspace = await getWorkspace(membership.workspaceId);
    if (!workspace || workspace.status !== 'active') continue;
    if (workspace.id !== cookieWorkspace) {
      setCookie(reply, WORKSPACE_COOKIE_NAME, workspace.id, {
        maxAgeSeconds: env.SESSION_TTL_DAYS * 86400,
        secure: (env.OAUTH_BASE_URL || '').startsWith('https://'),
      });
    }
    return { workspaceId: workspace.id, role: membership.role, userId: user.id };
  }
  return undefined;
}

function cookieSecure(): boolean {
  return (env.OAUTH_BASE_URL || '').startsWith('https://');
}

export function registerAuth(app: FastifyInstance): void {
  app.addHook('onRequest', (req, reply, done) => {
    const pathname = req.url.split('?')[0];

    if (!env.AUTH_ENABLED) {
      const context = systemWorkspace();
      (req as AuthedRequest).workspace = context;
      if (pathname.startsWith('/api/')) {
        runInWorkspace(context, () => done());
        return;
      }
      done();
      return;
    }

    // Public pages/endpoints do not need a session or workspace. `/api/auth/me` is the one public
    // endpoint that reflects the signed-in user and active workspace.
    if (isPublicPath(pathname) && pathname !== '/api/auth/me') {
      done();
      return;
    }

    void (async () => {
      const user = await resolveSession(readCookie(req, env.AUTH_COOKIE_NAME));

      if (user) (req as AuthedRequest).user = user;

      if (!user) {
        if (isPublicPath(pathname)) {
          done();
          return;
        }
        if (pathname.startsWith('/api/') || pathname.startsWith('/oauth/')) {
          reply.code(401).send({ error: 'not authenticated' });
          return;
        }
        done();
        return;
      }

      const workspace = await resolveActiveWorkspace(req, reply, user);
      if (workspace) {
        (req as AuthedRequest).workspace = workspace;
      }

      const workspaceBootstrap =
        pathname === '/api/workspaces'
        || /^\/api\/workspaces\/[^/]+(?:\/(?:switch|restore|export|archive|usage|audit|plan))?$/.test(pathname);
      if (!workspace && (pathname.startsWith('/api/') || pathname.startsWith('/oauth/')) && !isPublicPath(pathname) && !workspaceBootstrap) {
        reply.code(403).send({ error: 'no active workspace' });
        return;
      }

      const readOnlyRequest = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
      const viewerSwitch = /^\/api\/workspaces\/[^/]+\/switch$/.test(pathname);
      if (
        workspace?.role === 'viewer'
        && pathname.startsWith('/api/')
        && !readOnlyRequest
        && !pathname.startsWith('/api/auth/')
        && !viewerSwitch
      ) {
        reply.code(403).send({ error: 'viewer access is read-only' });
        return;
      }

      if (workspace) {
        runInWorkspace(workspace, () => done());
        return;
      }
      done();
    })().catch((err) => done(err));
  });
}

export function requireRole(...roles: UserRole[] | WorkspaceRole[]) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    // Auth disabled → behave exactly as before (safe rollout).
    if (!env.AUTH_ENABLED) return;

    const user = getAuthUser(req);
    if (!user) {
      reply.code(401).send({ error: 'not authenticated' });
      return;
    }
    const workspace = (req as AuthedRequest).workspace;
    if (!workspace) {
      reply.code(403).send({ error: 'no active workspace' });
      return;
    }
    if (!(roles as string[]).includes(workspace.role)) {
      reply.code(403).send({ error: 'insufficient role' });
    }
  };
}

const STAFF = parseStaffEmails(env.PLATFORM_STAFF_EMAILS);

/** Whether this signed-in user runs the platform (see lib/platformStaff.ts). */
export function userIsPlatformStaff(user: { email?: string } | undefined): boolean {
  if (!env.AUTH_ENABLED) return true;
  return isPlatformStaff(user?.email, STAFF);
}

/** Platform settings and workspace management: your team only, never clients. */
export async function requirePlatformStaff(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!env.AUTH_ENABLED) return;
  const user = getAuthUser(req);
  if (!user) {
    reply.code(401).send({ error: 'not authenticated' });
    return;
  }
  if (!userIsPlatformStaff(user)) {
    reply.code(403).send({ error: 'platform staff only' });
  }
}

export function workspaceCookieName(): string {
  return WORKSPACE_COOKIE_NAME;
}

export function clearWorkspaceCookie(reply: FastifyReply): void {
  reply.header('Set-Cookie', `${WORKSPACE_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${cookieSecure() ? '; Secure' : ''}`);
}
