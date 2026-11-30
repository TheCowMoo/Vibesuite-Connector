import type { FastifyInstance } from 'fastify';
import { redis } from '../../queue/connection';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  // Health probes should not flood the request log.
  app.get('/healthz', { logLevel: 'warn' }, async () => ({ status: 'ok' }));

  app.get('/readyz', { logLevel: 'warn' }, async (_req, reply) => {
    try {
      await redis.ping();
      reply.send({ status: 'ready' });
    } catch {
      reply.code(503).send({ status: 'not_ready', error: 'redis unavailable' });
    }
  });
}
