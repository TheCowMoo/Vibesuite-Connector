import type { FastifyInstance, FastifyRequest } from 'fastify';
import { env } from '../../config/env';
import { readCookie } from '../../lib/cookies';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sameOrigin(candidate: string, baseUrl: string): boolean {
  try {
    return new URL(candidate).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}

/**
 * Origin/Referer check for cookie-authenticated state-changing requests.
 *
 * SameSite=Lax already blocks most cross-site POSTs; this is the second layer for browsers and
 * edge cases. Public webhooks and token flows do not carry a session cookie, so they are skipped.
 */
export function requestOriginAllowed(req: FastifyRequest, baseUrl = env.OAUTH_BASE_URL): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin) return sameOrigin(origin, baseUrl);

  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  return referer ? sameOrigin(referer, baseUrl) : false;
}

export interface CsrfGuardOptions {
  enabled?: boolean;
  cookieName?: string;
  baseUrl?: string;
}

export function registerCsrfGuard(app: FastifyInstance, options: CsrfGuardOptions = {}): void {
  const enabled = options.enabled ?? env.AUTH_ENABLED;
  if (!enabled) return;

  const cookieName = options.cookieName ?? env.AUTH_COOKIE_NAME;
  const baseUrl = options.baseUrl ?? env.OAUTH_BASE_URL;

  app.addHook('onRequest', async (req, reply) => {
    if (SAFE_METHODS.has(req.method.toUpperCase())) return;
    if (!readCookie(req, cookieName)) return;
    if (requestOriginAllowed(req, baseUrl)) return;
    reply.code(403).send({ error: 'cross-origin request rejected' });
  });
}
