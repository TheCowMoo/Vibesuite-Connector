import { describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerCsrfGuard, requestOriginAllowed } from '../../src/api/middleware/csrf';

const BASE = 'https://connect.example.com';
const COOKIE = 'session=abc';

function req(headers: Record<string, string>) {
  return { headers } as never;
}

async function build(enabled = true): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  registerCsrfGuard(app, { enabled, cookieName: 'session', baseUrl: BASE });
  app.post('/mutate', async () => ({ ok: true }));
  app.get('/read', async () => ({ ok: true }));
  await app.ready();
  return app;
}

describe('requestOriginAllowed', () => {
  it('accepts a matching Origin or Referer', () => {
    expect(requestOriginAllowed(req({ origin: BASE }), BASE)).toBe(true);
    expect(requestOriginAllowed(req({ referer: `${BASE}/campaigns` }), BASE)).toBe(true);
  });

  it('rejects a mismatched, malformed or missing origin', () => {
    expect(requestOriginAllowed(req({ origin: 'https://evil.example' }), BASE)).toBe(false);
    expect(requestOriginAllowed(req({ origin: 'null' }), BASE)).toBe(false);
    expect(requestOriginAllowed(req({}), BASE)).toBe(false);
  });
});

describe('CSRF origin guard', () => {
  it('rejects a cookie-authenticated cross-origin write', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: { cookie: COOKIE, origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    await app.close();
  });

  it('accepts a same-origin write', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: { cookie: COOKIE, origin: BASE },
    });
    expect(res.statusCode).toBe(200);
    await app.close();
  });

  it('accepts a same-origin Referer when Origin is absent', async () => {
    const app = await build();
    const res = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: { cookie: COOKIE, referer: `${BASE}/settings` },
    });
    expect(res.statusCode).toBe(200);
    await app.close();
  });

  it('skips requests without a session cookie and safe methods', async () => {
    const app = await build();
    const noCookie = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: { origin: 'https://evil.example' },
    });
    expect(noCookie.statusCode).toBe(200);

    const read = await app.inject({
      method: 'GET',
      url: '/read',
      headers: { cookie: COOKIE, origin: 'https://evil.example' },
    });
    expect(read.statusCode).toBe(200);
    await app.close();
  });

  it('does nothing when auth is disabled', async () => {
    const app = await build(false);
    const res = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: { cookie: COOKIE, origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(200);
    await app.close();
  });
});
