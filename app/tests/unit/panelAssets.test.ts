import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/queue/connection', () => ({ redis: {} }));
vi.mock('../../src/queue/queues', () => ({ syncQueue: {}, listSegmentQueue: {}, emailVerifyQueue: {} }));

import path from 'node:path';
import { buildApp, panelAssetVersion, versionAssetUrls } from '../../src/api/app';

const publicDir = path.resolve(__dirname, '..', '..', 'public');

describe('panel asset caching', () => {
  it('adds the version to the shell scripts and stylesheet, and nothing else', () => {
    const html = [
      '<link rel="icon" href="/static/favicon.png" />',
      '<link href="https://fonts.googleapis.com/css2?family=Roboto" rel="stylesheet" />',
      '<link rel="stylesheet" href="/static/styles.css" />',
      '<script src="/static/app.js"></script>',
    ].join('\n');
    const out = versionAssetUrls(html, 'abc123');
    expect(out).toContain('href="/static/styles.css?v=abc123"');
    expect(out).toContain('src="/static/app.js?v=abc123"');
    expect(out).toContain('href="/static/favicon.png"');
    expect(out).toContain('css2?family=Roboto"');
  });

  it('serves versioned files as cacheable for a year and unversioned ones as before', async () => {
    const app = buildApp();
    await app.ready();
    const version = panelAssetVersion(publicDir);

    const shell = await app.inject({ method: 'GET', url: '/' });
    expect(shell.body).toContain(`/static/app.js?v=${version}"`);
    expect(shell.body).toContain(`/static/styles.css?v=${version}"`);

    const versioned = await app.inject({ method: 'GET', url: `/static/app.js?v=${version}` });
    expect(versioned.statusCode).toBe(200);
    expect(versioned.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    // An old tab asking for a previous version must not pin the new file under the old name.
    const stale = await app.inject({ method: 'GET', url: '/static/app.js?v=000000000000' });
    expect(stale.headers['cache-control']).not.toContain('immutable');

    const plain = await app.inject({ method: 'GET', url: '/static/logo.png' });
    expect(plain.statusCode).toBe(200);
    expect(plain.headers['cache-control']).not.toContain('immutable');

    const missing = await app.inject({ method: 'GET', url: `/static/nope.js?v=${version}` });
    expect(missing.headers['cache-control'] ?? '').not.toContain('immutable');
    await app.close();
  });
});
