import { afterEach, describe, expect, it, vi } from 'vitest';

const SAFE_KEY = 'a'.repeat(64);

function stubBaseEnv(overrides: Record<string, string> = {}): void {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('OAUTH_BASE_URL', 'https://connect.example.com');
  vi.stubEnv('GOOGLE_WEBHOOK_URL', 'https://connect.example.com/webhooks/google/calendar');
  vi.stubEnv('AUTH_ENABLED', 'true');
  vi.stubEnv('CREDENTIALS_ENCRYPTION_KEY', SAFE_KEY);
  for (const [key, value] of Object.entries(overrides)) vi.stubEnv(key, value);
}

async function importEnv() {
  vi.resetModules();
  return import('../../src/config/env');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('production environment guard', () => {
  it('starts with auth on, a strong key and an https public URL', async () => {
    stubBaseEnv();
    const mod = await importEnv();
    expect(mod.env.NODE_ENV).toBe('production');
    expect(mod.env.AUTH_ENABLED).toBe(true);
  });

  it('refuses to start with auth off', async () => {
    stubBaseEnv({ AUTH_ENABLED: 'false' });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(importEnv()).rejects.toThrow('Unsafe production configuration');
    expect(String(error.mock.calls[0]?.[0])).toContain('AUTH_ENABLED');
  });

  it('refuses to start without a strong encryption key', async () => {
    stubBaseEnv({ CREDENTIALS_ENCRYPTION_KEY: '' });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(importEnv()).rejects.toThrow('Unsafe production configuration');
    expect(String(error.mock.calls[0]?.[0])).toContain('CREDENTIALS_ENCRYPTION_KEY');

    stubBaseEnv({ CREDENTIALS_ENCRYPTION_KEY: 'too-short' });
    await expect(importEnv()).rejects.toThrow('Unsafe production configuration');
    expect(String(error.mock.calls[1]?.[0])).toContain('at least 32 characters');
  });

  it('refuses to start with an http public URL', async () => {
    stubBaseEnv({ OAUTH_BASE_URL: 'http://connect.example.com' });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(importEnv()).rejects.toThrow('Unsafe production configuration');
    expect(String(error.mock.calls[0]?.[0])).toContain('OAUTH_BASE_URL');
  });

  it('leaves development permissive but warns about unsafe defaults', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('OAUTH_BASE_URL', 'http://localhost:3000');
    vi.stubEnv('GOOGLE_WEBHOOK_URL', 'http://localhost:3000/webhooks/google/calendar');
    vi.stubEnv('AUTH_ENABLED', 'false');
    vi.stubEnv('CREDENTIALS_ENCRYPTION_KEY', '');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const mod = await importEnv();
    expect(mod.env.AUTH_ENABLED).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('AUTH_ENABLED=false'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('CREDENTIALS_ENCRYPTION_KEY'));
  });

  it('only warns when the Google webhook URL is not https', async () => {
    stubBaseEnv({ GOOGLE_WEBHOOK_URL: 'http://connect.example.com/webhooks/google/calendar' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mod = await importEnv();
    expect(mod.env.GOOGLE_WEBHOOK_URL.startsWith('http://')).toBe(true);
    expect(String(warn.mock.calls[0]?.[0])).toContain('GOOGLE_WEBHOOK_URL');
  });
});
