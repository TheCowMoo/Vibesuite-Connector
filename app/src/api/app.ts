import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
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
import { videoRoutes } from './routes/video';
import { errorHandler } from './middleware/errorHandler';
import { registerAuth } from './middleware/requireAuth';
import { authRoutes } from './routes/auth';
import { workspaceRoutes } from './routes/workspaces';
import { teamRoutes } from './routes/team';
import { senderRoutes } from './routes/senders';
import { campaignRoutes } from './routes/campaigns';
import { advisorRoutes } from './routes/advisor';
import { statsRoutes } from './routes/stats';
import { deliverabilityRoutes } from './routes/deliverability';

const MAX_REQUEST_BODY_BYTES = 25 * 1024 * 1024;

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: MAX_REQUEST_BODY_BYTES });

  app.setErrorHandler(errorHandler);

  // Deny-by-default API auth (no-op unless AUTH_ENABLED=true).
  registerAuth(app);

  const publicDir = path.resolve(__dirname, '..', '..', 'public');
  void app.register(fastifyStatic, { root: publicDir, prefix: '/static/' });

  // Control panel (single page). `/invite` serves the same shell so invite
  // links resolve; the client reads ?token= and shows the accept-invite view.
  const serveSpa = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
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


