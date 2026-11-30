import type { FastifyInstance } from 'fastify';
import { env } from '../../config/env';

const BASE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // The shell loads the Roboto stylesheet from Google Fonts. Keep this list narrow if you self-host it.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
].join('; ');

/** HTTPS deployments also upgrade accidental http subresource requests. */
export function contentSecurityPolicy(baseUrl: string = env.OAUTH_BASE_URL): string {
  return baseUrl.startsWith('https://') ? `${BASE_CSP}; upgrade-insecure-requests` : BASE_CSP;
}

/**
 * Headers every response gets before a route runs, so even an auth/CSRF rejection carries them.
 * Token pages override Referrer-Policy with `no-referrer` in their own handler.
 */
export function registerSecurityHeaders(app: FastifyInstance): void {
  app.addHook('onRequest', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Content-Security-Policy', contentSecurityPolicy());
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  });
}
