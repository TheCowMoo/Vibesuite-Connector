import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import type { Server } from 'node:http';

const redisMock = vi.hoisted(() => ({ ping: vi.fn() }));

vi.mock('../../src/queue/connection', () => ({ redis: { ping: redisMock.ping } }));

import { startMetricsServer } from '../../src/lib/metricsServer';

let server: Server | undefined;

async function start(): Promise<number> {
  server = startMetricsServer(0);
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('metrics server did not bind a port');
  return address.port;
}

function get(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      })
      .on('error', reject);
  });
}

afterEach(async () => {
  vi.clearAllMocks();
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;
  }
});

describe('worker metrics server health endpoints', () => {
  it('serves liveness, readiness and metrics', async () => {
    redisMock.ping.mockResolvedValue('PONG');
    const port = await start();

    expect(await get(port, '/healthz')).toMatchObject({ status: 200 });
    expect(await get(port, '/readyz')).toMatchObject({ status: 200 });
    expect((await get(port, '/metrics')).status).toBe(200);
    expect((await get(port, '/unknown')).status).toBe(404);
    expect(redisMock.ping).toHaveBeenCalled();
  });

  it('reports not ready when Redis is unavailable', async () => {
    redisMock.ping.mockRejectedValue(new Error('redis down'));
    const port = await start();

    const res = await get(port, '/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toContain('not_ready');
    expect(await get(port, '/healthz')).toMatchObject({ status: 200 });
  });
});
