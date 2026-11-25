import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Small lists still use one JSON request, so the proxy and Fastify keep their matching edge limit.
 * Large lists bypass that limit by sending small chunks through the resumable upload routes.
 */
const appDir = process.cwd();
const repoRoot = join(appDir, '..');
const nginxConf = readFileSync(join(repoRoot, 'nginx', 'conf.d', 'default.conf'), 'utf8');
const appSource = readFileSync(join(appDir, 'src', 'api', 'app.ts'), 'utf8');
const appJs = readFileSync(join(appDir, 'public', 'app.js'), 'utf8');
const uploadRoute = readFileSync(join(appDir, 'src', 'api', 'routes', 'listUploads.ts'), 'utf8');

describe('list upload limits', () => {
  it('allows 25 MB at the Nginx edge for the small single-request path', () => {
    expect(nginxConf).toMatch(/client_max_body_size\s+25m;/);
  });

  it('allows 25 MB in Fastify for the small single-request path', () => {
    expect(appSource).toContain('const MAX_REQUEST_BODY_BYTES = 25 * 1024 * 1024;');
    expect(appSource).toContain('bodyLimit: MAX_REQUEST_BODY_BYTES');
  });

  it('routes large files through chunk upload instead of one giant JSON body', () => {
    expect(uploadRoute).toContain("app.post('/api/list-uploads'");
    expect(uploadRoute).toContain("app.put('/api/list-uploads/:id/chunks/:index'");
    expect(uploadRoute).toContain("app.post('/api/list-uploads/:id/complete'");
    expect(appJs).toContain("api('/api/list-uploads'");
    expect(appJs).toContain('TextDecoder');
    expect(appJs).toContain('blob.slice(startByte, endByte)');
  });

  it('turns a 413 into a useful panel message', () => {
    expect(appJs).toContain('res.status === 413');
    expect(appJs).toContain('uploads in chunks');
    expect(appJs).not.toContain('up to 25 MB');
  });
});
