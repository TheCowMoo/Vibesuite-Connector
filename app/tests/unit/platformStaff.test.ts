import { describe, expect, it } from 'vitest';
import { isPlatformStaff, parseStaffEmails } from '../../src/lib/platformStaff';

describe('platform staff', () => {
  it('parses a comma, semicolon or space separated list, case-insensitively', () => {
    expect([...parseStaffEmails(' Ops@Vibesuite.io, ana@vibesuite.io;bo@vibesuite.io  ')]).toEqual([
      'ops@vibesuite.io',
      'ana@vibesuite.io',
      'bo@vibesuite.io',
    ]);
  });

  it('treats only listed emails as staff', () => {
    const staff = parseStaffEmails('ops@vibesuite.io');
    expect(isPlatformStaff('OPS@vibesuite.io', staff)).toBe(true);
    expect(isPlatformStaff('client@acme.com', staff)).toBe(false);
    expect(isPlatformStaff(undefined, staff)).toBe(false);
  });

  it('keeps existing installs unchanged until the list is set', () => {
    expect(isPlatformStaff('anyone@acme.com', parseStaffEmails(''))).toBe(true);
  });
});
