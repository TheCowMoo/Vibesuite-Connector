// Serves the panel exactly as the API does (/ → index.html, /static/* → public/*) with no backend,
// so the "panel" tests can mock /api/* in the browser and run anywhere — no Redis needed.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '..', 'public');
const port = Number(process.env.PORT || 4310);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

http
  .createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      // Tests mock every API call; anything that reaches here is a missing mock.
      res.writeHead(501, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `no mock for ${req.method} ${url.pathname}` }));
      return;
    }
    let file = path.join(publicDir, 'index.html');
    if (url.pathname.startsWith('/static/')) {
      file = path.resolve(publicDir, '.' + url.pathname.slice('/static'.length));
      if (!file.startsWith(publicDir)) {
        res.writeHead(403);
        res.end();
        return;
      }
    }
    fs.readFile(file, (err, body) => {
      if (err) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    });
  })
  .listen(port, () => console.log(`panel static server on http://localhost:${port}`));
