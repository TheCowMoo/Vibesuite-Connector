import http from 'node:http';
import { redis } from '../queue/connection';
import { renderMetrics } from './metrics';
import { logger } from './logger';

export function startMetricsServer(port: number): http.Server {
  const server = http.createServer((req, res) => {
    void (async () => {
      if (req.url === '/metrics') {
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        res.end(renderMetrics());
        return;
      }
      if (req.url === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.url === '/readyz') {
        try {
          await redis.ping();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ready' }));
        } catch {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'not_ready', error: 'redis unavailable' }));
        }
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
    })().catch((err) => {
      logger.error({ err: (err as Error).message }, 'metrics server request failed');
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'internal error' }));
      } else {
        res.destroy();
      }
    });
  });

  server.listen(port, '0.0.0.0', () => logger.info({ port }, 'metrics server listening'));
  return server;
}
