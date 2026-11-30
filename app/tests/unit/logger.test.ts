import { describe, expect, it } from 'vitest';
import { redactTokenQuery } from '../../src/lib/logger';

describe('redactTokenQuery', () => {
  it('redacts token, key and secret query values', () => {
    expect(redactTokenQuery('/signup?token=abc123')).toBe('/signup?token=[REDACTED]');
    expect(redactTokenQuery('/webhooks/signup?key=super-secret')).toBe(
      '/webhooks/signup?key=[REDACTED]',
    );
    expect(redactTokenQuery('/api/thing?secret=abc&x=1')).toBe(
      '/api/thing?secret=[REDACTED]&x=1',
    );
  });

  it('redacts multiple occurrences and keeps fragments', () => {
    expect(redactTokenQuery('/a?token=1&b=2&token=3#frag')).toBe(
      '/a?token=[REDACTED]&b=2&token=[REDACTED]#frag',
    );
  });

  it('leaves URLs without secrets untouched', () => {
    expect(redactTokenQuery('/healthz')).toBe('/healthz');
    expect(redactTokenQuery('/api/campaigns?status=active')).toBe('/api/campaigns?status=active');
  });
});
