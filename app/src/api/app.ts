import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import fastifyStatic from '@fastify/static';
import { env } from '../config/env';
import { logger as rootLogger } from '../lib/logger';
import { webhookRoutes } from './routes/webhook';
import { signupRoutes } from './routes/signups';
import { healthRoutes } from './routes/health';
import { metricsRoutes } from './routes/metrics';
import { connectionRoutes } from './routes/connections';
import { oauthRoutes } from './routes/oauth';
import { infoRoutes } from './routes/info';
import { integrationRoutes } from './routes/integrations';
import { aiRoutes } from './routes/ai';
import { listRoutes } from './routes/lists';
import { listUploadRoutes } from './routes/listUploads';
import { knowledgeRoutes } from './routes/knowledge';
import { inviteRoutes } from './routes/invites';
import { sessionRoutes } from './routes/sessions';
import { callSetupRoutes } from './routes/callSetups';
import { videoRoutes } from './routes/video';
import { errorHandler } from './middleware/errorHandler';
import { registerAuth } from './middleware/requireAuth';
import { registerSecurityHeaders } from './middleware/securityHeaders';
import { registerCsrfGuard } from './middleware/csrf';
import { authRoutes } from './routes/auth';
import { workspaceRoutes } from './routes/workspaces';
import { teamRoutes } from './routes/team';
import { senderRoutes } from './routes/senders';
import { campaignRoutes } from './routes/campaigns';
import { advisorRoutes } from './routes/advisor';
import { statsRoutes } from './routes/stats';
import { deliverabilityRoutes } from './routes/deliverability';

const MAX_REQUEST_BODY_BYTES = 25 * 1024 * 1024;

export interface BuildAppOptions {
  /** The API entrypoint passes the shared pino logger; tests keep the default quiet. */
  logger?: boolean | typeof rootLogger;
}

/**
 * Behind nginx every request arrives from nginx's own address, so without this `req.ip` is the
 * same for every visitor: sign-in and password-reset limits then count by email alone (ten wrong
 * passwords from anyone lock a known address out) and the audit trail records the proxy.
 *
 * A list of proxy addresses, not `true`: nginx appends the real client address to whatever
 * X-Forwarded-For the visitor sent, so trusting the whole header would let a visitor choose their
 * own address. (Fastify 5 deliberately ignores a bare hop count for the same reason.)
 */
export function trustProxyOption(trustedProxies: string): string[] | false {
  const list = trustedProxies
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length ? list : false;
}

/** Short fingerprint of the panel's own files (scripts, styles, shell). */
export function panelAssetVersion(publicDir: string): string {
  const hash = createHash('sha256');
  const files = fs
    .readdirSync(publicDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(js|css|html)$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  for (const name of files) {
    hash.update(name);
    hash.update(fs.readFileSync(path.join(publicDir, name)));
  }
  return hash.digest('hex').slice(0, 12);
}

/** Add `?v=<version>` to the shell's own script and stylesheet URLs. */
export function versionAssetUrls(html: string, version: string): string {
  return html.replace(/((?:src|href)="\/static\/[^"?#]+\.(?:js|css))"/g, `$1?v=${version}"`);
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  // Fastify 5 takes a ready-made pino instance as `loggerInstance`; `logger` is only for
  // true/false or a plain options object.
  const loggerOption =
    options.logger && typeof options.logger === 'object'
      ? { loggerInstance: options.logger }
      : { logger: options.logger ?? false };
  const app = Fastify({
    ...loggerOption,
    trustProxy: trustProxyOption(env.TRUSTED_PROXIES),
    bodyLimit: MAX_REQUEST_BODY_BYTES,
    genReqId: (req) => {
      const header = req.headers['x-request-id'];
      // Keep caller-supplied ids to a safe header/log charset; never echo arbitrary bytes.
      if (typeof header === 'string' && /^[A-Za-z0-9._:-]{1,200}$/.test(header)) return header;
      return randomUUID();
    },
    // A concrete pino instance narrows Fastify's logger generic; routes accept the base
    // FastifyInstance shape, so pin the options type here.
  } as FastifyServerOptions);

  app.setErrorHandler(errorHandler);

  // Set hardening headers before any route can reject the request.
  registerSecurityHeaders(app);
  // Echo the request id so a client can quote it when reporting a problem.
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('X-Request-Id', req.id);
    return payload;
  });
  // Second CSRF layer for cookie-authenticated writes (no-op unless AUTH_ENABLED=true).
  registerCsrfGuard(app);
  // Deny-by-default API auth (no-op unless AUTH_ENABLED=true).
  registerAuth(app);

  const publicDir = path.resolve(__dirname, '..', '..', 'public');
  void app.register(fastifyStatic, { root: publicDir, prefix: '/static/' });

  // Production reads the shell once at boot; development keeps live-reload behaviour.
  // Outside development the shell's scripts and stylesheet are requested as `file.js?v=<hash>`.
  // The hash changes whenever any panel file changes, so those URLs can be cached for a year:
  // a returning visitor downloads nothing, and a deploy is picked up on the next page load.
  const assetVersion = env.NODE_ENV === 'development' ? null : panelAssetVersion(publicDir);
  const spaHtml = assetVersion
    ? versionAssetUrls(fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8'), assetVersion)
    : null;

  app.addHook('onSend', async (req, reply, payload) => {
    if (assetVersion && req.url.startsWith('/static/') && reply.statusCode < 400) {
      const query = req.url.split('?')[1] ?? '';
      if (new URLSearchParams(query).get('v') === assetVersion) {
        reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
    return payload;
  });

  // Control panel (single page). `/invite` serves the same shell so invite
  // links resolve; the client reads ?token= and shows the accept-invite view.
  const serveSpa = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const html = spaHtml ?? fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
    reply.header('Content-Type', 'text/html; charset=utf-8');
    // Token-bearing pages must never leak the token through Referer or a shared cache.
    const pathname = req.url.split('?')[0];
    if (pathname === '/reset-password' || pathname === '/signup' || pathname === '/invite') {
      reply.header('Referrer-Policy', 'no-referrer').header('Cache-Control', 'no-store');
    }
    reply.send(html);
  };
  app.get('/', serveSpa);
  app.get('/invite', serveSpa);
  app.get('/signup', serveSpa);
  app.get('/forgot-password', serveSpa);
  app.get('/reset-password', serveSpa);

  void app.register(infoRoutes);
  void app.register(integrationRoutes);
  void app.register(aiRoutes);
  void app.register(listRoutes);
  void app.register(listUploadRoutes);
  void app.register(knowledgeRoutes);
  void app.register(inviteRoutes);
  void app.register(sessionRoutes);
  void app.register(callSetupRoutes);
  void app.register(videoRoutes);
  void app.register(authRoutes);
  void app.register(workspaceRoutes);
  void app.register(teamRoutes);
  void app.register(senderRoutes);
  void app.register(campaignRoutes);
  void app.register(advisorRoutes);
  void app.register(statsRoutes);
  void app.register(deliverabilityRoutes);
  void app.register(healthRoutes);
  void app.register(metricsRoutes);
  void app.register(webhookRoutes);
  void app.register(signupRoutes);
  void app.register(connectionRoutes);
  void app.register(oauthRoutes);

  return app;
}


