import { describe, expect, it } from 'vitest';
import {
  formatSignupExpiry,
  normalizeSignupRequest,
  publicSignup,
  signupUrlFor,
  type SignupRecord,
} from '../../src/domain/signup';

const defaults = { role: 'viewer' as const, expiresInHours: 72 };

describe('normalizeSignupRequest', () => {
  it('normalises a complete webhook payload', () => {
    const out = normalizeSignupRequest(
      {
        email: '  JANE@Example.COM ',
        name: '  Jane   Doe ',
        workspaceId: 'ws-1',
        role: 'member',
        expiresInHours: 24,
        metadata: { ghlContactId: 'c-1', paid: true, seats: 2 },
        eventId: 'evt-1',
        sendEmail: false,
      },
      defaults,
    );

    expect(out).toEqual({
      ok: true,
      value: {
        email: 'jane@example.com',
        name: 'Jane   Doe',
        workspaceId: 'ws-1',
        workspaceSlug: undefined,
        role: 'member',
        expiresInHours: 24,
        metadata: { ghlContactId: 'c-1', paid: true, seats: 2 },
        sendEmail: false,
        eventId: 'evt-1',
      },
    });
  });

  it('applies the configured defaults', () => {
    const out = normalizeSignupRequest({ email: 'a@b.co', workspaceSlug: 'acme' }, defaults);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.value.role).toBe('viewer');
      expect(out.value.expiresInHours).toBe(72);
      expect(out.value.sendEmail).toBe(false);
    }
  });

  it('allows opting into email delivery explicitly', () => {
    const out = normalizeSignupRequest(
      { email: 'a@b.co', workspaceId: 'ws-1', sendEmail: true },
      defaults,
    );
    expect(out.ok && out.value.sendEmail).toBe(true);
  });

  it('rejects a missing or malformed email', () => {
    expect(normalizeSignupRequest({ workspaceId: 'ws-1' }, defaults)).toEqual({
      ok: false,
      error: 'a valid email is required',
    });
    expect(normalizeSignupRequest({ email: 'nope', workspaceId: 'ws-1' }, defaults).ok).toBe(false);
  });

  it('requires a workspace reference', () => {
    expect(normalizeSignupRequest({ email: 'a@b.co' }, defaults)).toEqual({
      ok: false,
      error: 'workspaceId or workspaceSlug is required',
    });
  });

  it('refuses roles a webhook must never grant', () => {
    for (const role of ['owner', 'admin', 'superuser']) {
      expect(normalizeSignupRequest({ email: 'a@b.co', workspaceId: 'ws-1', role }, defaults)).toEqual({
        ok: false,
        error: 'role must be viewer or member',
      });
    }
  });

  it('bounds the expiry window', () => {
    for (const value of [0, 721, 'soon']) {
      expect(
        normalizeSignupRequest(
          { email: 'a@b.co', workspaceId: 'ws-1', expiresInHours: value },
          defaults,
        ).ok,
      ).toBe(false);
    }
  });

  it('rejects non-boolean sendEmail and hostile metadata', () => {
    expect(
      normalizeSignupRequest({ email: 'a@b.co', workspaceId: 'ws-1', sendEmail: 'yes' }, defaults).ok,
    ).toBe(false);
    expect(
      normalizeSignupRequest(
        { email: 'a@b.co', workspaceId: 'ws-1', metadata: { nested: { a: 1 } } },
        defaults,
      ).ok,
    ).toBe(false);
  });

  it('ignores unknown fields from a larger GHL payload', () => {
    const out = normalizeSignupRequest(
      {
        email: 'a@b.co',
        workspaceId: 'ws-1',
        firstName: 'Jane',
        locationId: 'loc-1',
        customFields: [{ id: 'x' }],
      },
      defaults,
    );
    expect(out.ok).toBe(true);
  });
});

describe('signup URLs', () => {
  it('builds a token URL without a trailing slash on the base', () => {
    expect(signupUrlFor('a+b/c', 'https://connect.example.com/')).toBe(
      'https://connect.example.com/signup?token=a%2Bb%2Fc',
    );
  });
});

describe('formatSignupExpiry', () => {
  it('uses a stable UTC string', () => {
    expect(formatSignupExpiry(Date.UTC(2026, 11, 3, 14, 30))).toBe('3 Dec 2026, 14:30 UTC');
  });
});

describe('publicSignup', () => {
  it('never exposes the token hash or delivery internals', () => {
    const record: SignupRecord = {
      id: 's1',
      workspaceId: 'ws-1',
      email: 'jane@example.com',
      emailLower: 'jane@example.com',
      name: 'Jane',
      role: 'viewer',
      tokenHash: 'secret-hash',
      createdBy: 'signup-webhook',
      createdAt: Date.UTC(2026, 10, 30),
      expiresAt: Date.UTC(2026, 11, 3),
      status: 'pending',
      deliveryOk: true,
      deliveryVia: 'ghl',
    };

    const safe = publicSignup(record, Date.UTC(2026, 10, 30));
    expect(safe).toMatchObject({
      id: 's1',
      email: 'jane@example.com',
      role: 'viewer',
      status: 'pending',
      expiresAt: '2026-12-03T00:00:00.000Z',
    });
    expect(JSON.stringify(safe)).not.toContain('secret-hash');
    expect(JSON.stringify(safe)).not.toContain('ghl');
  });

  it('reports a never-clicked expired link as expired', () => {
    const record: SignupRecord = {
      id: 's1',
      workspaceId: 'ws-1',
      email: 'jane@example.com',
      emailLower: 'jane@example.com',
      role: 'viewer',
      tokenHash: 'hash',
      createdBy: 'signup-webhook',
      createdAt: 1,
      expiresAt: 2,
      status: 'pending',
    };
    expect(publicSignup(record, 3).status).toBe('expired');
  });
});
