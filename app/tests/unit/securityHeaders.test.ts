import { describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { contentSecurityPolicy, registerSecurityHeaders } from '../../src/api/middleware/securityHeaders';

async function build(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  registerSecurityHeaders(app);
  app.get('/plain', async () => ({ ok: true }));
  app.get('/token-page', async (_req, reply) => {
    reply.header('Referrer-Policy', 'no-referrer');
    return { ok: true };
  });
  await app.ready();
  return app;
}

describe('security headers', () => {
  it('sets the shared hardening headers on responses', async () => {
    const app = await build();
    const res = await app.inject({ method: 'GET', url: '/plain' });

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    await app.close();
  });

  it('lets token pages override Referrer-Policy', async () => {
    const app = await build();
    const res = await app.inject({ method: 'GET', url: '/token-page' });
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    await app.close();
  });

  it('adds upgrade-insecure-requests only when the public URL is https', () => {
    expect(contentSecurityPolicy('https://connect.example.com')).toContain('upgrade-insecure-requests');
    expect(contentSecurityPolicy('http://localhost:3000')).not.toContain('upgrade-insecure-requests');
  });
});
