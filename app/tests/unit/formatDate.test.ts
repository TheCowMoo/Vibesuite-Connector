import { describe, expect, it } from 'vitest';
import formatDateModule from '../../public/formatDate.js';

const { formatDateTime, formatDate, formatTime, formatRange, zoneName } = formatDateModule;

const MANILA = { timeZone: 'Asia/Manila', now: Date.UTC(2026, 11, 1) };
// 3 Dec 2026, 14:00 in Manila (UTC+8) = 06:00 UTC.
const DEC3_2PM = Date.UTC(2026, 11, 3, 6, 0);

describe('formatDate', () => {
  it('formats a date and 12-hour time in the given zone', () => {
    expect(formatDateTime(DEC3_2PM, MANILA)).toBe('Thu 3 Dec, 2:00 PM');
    expect(formatDateTime(DEC3_2PM, { timeZone: 'UTC', now: MANILA.now })).toBe('Thu 3 Dec, 6:00 AM');
  });

  it('adds the zone name when asked', () => {
    expect(formatDateTime(DEC3_2PM, { ...MANILA, zone: true })).toBe('Thu 3 Dec, 2:00 PM (Manila time)');
    expect(zoneName('America/Argentina/Buenos_Aires')).toBe('Buenos Aires time');
    expect(zoneName('UTC')).toBe('UTC');
  });

  it('hides midnight unless told otherwise, and shows the year only when it differs', () => {
    const midnight = Date.UTC(2026, 11, 2, 16, 0); // 00:00 Manila on 3 Dec
    expect(formatDateTime(midnight, MANILA)).toBe('Thu 3 Dec');
    expect(formatDateTime(midnight, { ...MANILA, time: 'always' })).toBe('Thu 3 Dec, 12:00 AM');
    expect(formatDate(Date.UTC(2027, 0, 5, 6), MANILA)).toBe('Tue 5 Jan 2027');
  });

  it('shows a date-only value as that calendar day in every zone', () => {
    expect(formatDateTime('2026-12-02', { ...MANILA, zone: true })).toBe('Wed 2 Dec');
    expect(formatDateTime('2026-12-02', { timeZone: 'America/New_York', now: MANILA.now })).toBe('Wed 2 Dec');
    expect(formatDateTime('2027-01-04', MANILA)).toBe('Mon 4 Jan 2027');
  });

  it('accepts ISO strings and tolerates junk', () => {
    expect(formatDateTime('2026-12-03T06:00:00Z', MANILA)).toBe('Thu 3 Dec, 2:00 PM');
    expect(formatDateTime(undefined, MANILA)).toBe('');
    expect(formatDateTime('not a date', MANILA)).toBe('not a date');
  });

  it('formats times and ranges', () => {
    expect(formatTime(DEC3_2PM, MANILA)).toBe('2:00 PM');
    expect(formatRange(DEC3_2PM, DEC3_2PM + 90 * 60000, { ...MANILA, zone: true })).toBe(
      'Thu 3 Dec, 2:00 PM – 3:30 PM (Manila time)',
    );
    expect(formatRange(DEC3_2PM, DEC3_2PM + 86400000, MANILA)).toBe('Thu 3 Dec, 2:00 PM – Fri 4 Dec, 2:00 PM');
  });
});

describe('display zone (sample business)', () => {
  it('shows times in the display zone when set, and the browser zone again when cleared', () => {
    const now = Date.UTC(2026, 11, 1);
    try {
      formatDateModule.setDisplayZone('America/New_York');
      expect(formatDateModule.currentZone()).toBe('America/New_York');
      // 06:00 UTC on 3 Dec is 1:00 AM in New York.
      expect(formatDateTime(DEC3_2PM, { zone: true, now })).toBe('Thu 3 Dec, 1:00 AM (New York time)');
      // A zone passed in still wins.
      expect(formatDateTime(DEC3_2PM, MANILA)).toBe('Thu 3 Dec, 2:00 PM');
    } finally {
      formatDateModule.setDisplayZone(null);
    }
    expect(formatDateModule.currentZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  });
});
