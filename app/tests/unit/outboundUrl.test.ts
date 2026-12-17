import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import axios from 'axios';
import {
  assertOutboundUrl,
  guardedLookup,
  guardedRequestConfig,
  isPrivateAddress,
  outboundUrlProblem,
} from '../../src/lib/outboundUrl';

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.18.0.2', // the Docker network Redis and the worker live on
    '192.168.1.10',
    '169.254.169.254', // cloud metadata service
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fe80::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    'not-an-ip',
  ])('blocks %s', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '203.0.113.9', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });
});

describe('outboundUrlProblem', () => {
  it('accepts ordinary webhook addresses', () => {
    expect(outboundUrlProblem('https://services.leadconnectorhq.com/hooks/abc', false)).toBeNull();
    expect(outboundUrlProblem('http://hooks.example.com:8080/x?y=1', false)).toBeNull();
  });

  it.each([
    'http://localhost:3000/hook',
    'http://redis:6379/',
    'http://app-worker:9090/metrics',
    'http://127.0.0.1/',
    'http://2130706433/', // 127.0.0.1 written as one number
    'http://0x7f.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/hook',
    'https://intranet.local/hook',
    'https://db.internal/hook',
  ])('refuses %s', (url) => {
    expect(outboundUrlProblem(url, false)).toMatch(/private or internal/);
  });

  it('refuses anything that is not http(s)', () => {
    expect(outboundUrlProblem('file:///etc/passwd', false)).toMatch(/http/);
    expect(outboundUrlProblem('gopher://example.com/', false)).toMatch(/http/);
    expect(outboundUrlProblem('not a url', false)).toMatch(/valid URL/);
  });

  it('lets private addresses through only when explicitly allowed', () => {
    expect(outboundUrlProblem('http://localhost:11434/v1', true)).toBeNull();
    expect(outboundUrlProblem('file:///etc/passwd', true)).toMatch(/http/);
    expect(() => assertOutboundUrl('http://redis:6379/', false)).toThrow(/blocked/);
  });
});

describe('guardedLookup', () => {
  it('refuses a name that resolves to a private address', async () => {
    const err = await new Promise<Error | null>((resolve) => {
      guardedLookup('localhost', {}, (e) => resolve(e));
    });
    expect(err?.message).toMatch(/private or internal/);
  });
});

describe('guardedRequestConfig', () => {
  let server: http.Server;
  let port = 0;

  beforeAll(async () => {
    server = http.createServer((_req, res) => res.end('secret'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // "localhost" passes no text check here on purpose: this proves the connection itself is
  // refused when a name resolves to a private address, which is what stops DNS tricks.
  it('refuses the connection when the name resolves privately', async () => {
    await expect(
      axios.post(`http://localhost:${port}/`, {}, { ...guardedRequestConfig(false), timeout: 3000 }),
    ).rejects.toThrow(/private or internal/);
  });

  it('adds nothing when private addresses are allowed', async () => {
    expect(guardedRequestConfig(true)).toEqual({});
    const res = await axios.post(`http://localhost:${port}/`, {}, { ...guardedRequestConfig(true), timeout: 3000 });
    expect(res.data).toBe('secret');
  });
});
