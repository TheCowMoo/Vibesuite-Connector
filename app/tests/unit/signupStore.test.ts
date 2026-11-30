import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/queue/connection', () => ({ redis: {} }));

import { revealSignupToken } from '../../src/domain/signupStore';
import { seal } from '../../src/lib/crypto';

describe('revealSignupToken', () => {
  it('returns the plaintext form used when no encryption key is configured', () => {
    expect(revealSignupToken({ tokenSealed: 'raw-token' }, undefined)).toBe('raw-token');
  });

  it('decrypts a sealed token with the same key', () => {
    const sealed = seal('raw-token', 'test-encryption-key');
    expect(sealed.startsWith('v1:')).toBe(true);
    expect(revealSignupToken({ tokenSealed: sealed }, 'test-encryption-key')).toBe('raw-token');
  });

  it('returns null when the key is missing or wrong', () => {
    const sealed = seal('raw-token', 'test-encryption-key');
    expect(revealSignupToken({ tokenSealed: sealed }, undefined)).toBeNull();
    expect(revealSignupToken({ tokenSealed: sealed }, 'wrong-key')).toBeNull();
  });

  it('returns null when no token was stored', () => {
    expect(revealSignupToken({}, 'test-encryption-key')).toBeNull();
  });
});
