import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { trustProxyOption } from '../../src/api/app';

async function seenIp(trusted: string, forwardedFor: string): Promise<string> {
  const app = Fastify({ trustProxy: trustProxyOption(trusted) });
  app.get('/ip', async (req) => ({ ip: req.ip }));
  const res = await app.inject({
    method: 'GET',
    url: '/ip',
    remoteAddress: '172.18.0.5', // the nginx container
    headers: { 'x-forwarded-for': forwardedFor },
  });
  await app.close();
  return (res.json() as { ip: string }).ip;
}

const DOCKER = 'uniquelocal,loopback';

describe('trustProxyOption', () => {
  it('uses the socket address when nothing is trusted', async () => {
    expect(trustProxyOption('')).toBe(false);
    expect(trustProxyOption(' , ')).toBe(false);
    expect(await seenIp('', '203.0.113.9')).toBe('172.18.0.5');
  });

  it('reads the visitor address that nginx appended', async () => {
    expect(trustProxyOption(' uniquelocal, loopback ')).toEqual(['uniquelocal', 'loopback']);
    expect(await seenIp(DOCKER, '203.0.113.9')).toBe('203.0.113.9');
  });

  /*
   * nginx appends the real address to whatever the visitor sent. A visitor who sends their own
   * X-Forwarded-For must not be able to pick the address the sign-in limit counts against.
   */
  it('ignores an address the visitor put in the header themselves', async () => {
    expect(await seenIp(DOCKER, '10.0.0.1, 203.0.113.9')).toBe('203.0.113.9');
    expect(await seenIp(DOCKER, '8.8.8.8, 203.0.113.9')).toBe('203.0.113.9');
  });

  it('looks further back when another listed proxy sits in front of nginx', async () => {
    expect(await seenIp(`${DOCKER},104.16.0.0/13`, '198.51.100.7, 104.16.0.1')).toBe('198.51.100.7');
  });

  it('does not believe the header when the request did not come from a listed proxy', async () => {
    expect(await seenIp('192.0.2.1', '203.0.113.9')).toBe('172.18.0.5');
  });
});
