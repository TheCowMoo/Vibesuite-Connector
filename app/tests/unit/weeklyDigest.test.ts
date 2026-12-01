import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIGEST_SETTINGS,
  digestSlot,
  localParts,
  parseDigestSettings,
  renderWeeklyDigest,
} from '../../src/domain/weeklyDigest';
import type { StatsOverview } from '../../src/domain/statsOverview';

function overview(over: Partial<StatsOverview['totals']> = {}, rsvp?: Partial<StatsOverview['rsvp']>): StatsOverview {
  return {
    days: 7,
    hasActivity: true,
    totals: {
      campaigns: 2, activeCampaigns: 1, invitations: 1240, pending: 0, failed: 0,
      sessions: 0, attendances: 0, noShows: 0, acceptanceRate: 38.5, responseRate: 80, attendanceRate: 0,
      ...over,
    },
    rsvp: { accepted: 300, declined: 100, tentative: 80, noResponse: 760, ...rsvp },
    verification: {} as StatsOverview['verification'],
    daily: [],
    byMailbox: [],
    topCampaigns: [
      { id: 'a', name: 'Dec <Masterclass>', status: 'active', sent: 900, failed: 0, failedRate: 0, accepted: 250, tentative: 50, responseRate: 83, attended: 0 },
      { id: 'b', name: 'Unsent', status: 'draft', sent: 0, failed: 0, failedRate: 0, accepted: 0, tentative: 0, responseRate: 0, attended: 0 },
    ],
  };
}

describe('parseDigestSettings', () => {
  it('fills defaults and keeps valid values', () => {
    const r = parseDigestSettings({ enabled: true, weekday: '5', hour: 8, timeZone: 'Asia/Manila' });
    expect(r).toEqual({ ok: true, value: { ...DEFAULT_DIGEST_SETTINGS, enabled: true, weekday: 5, hour: 8, timeZone: 'Asia/Manila' } });
  });

  it('rejects bad values and names the field', () => {
    expect(parseDigestSettings({ weekday: 7 })).toMatchObject({ ok: false, field: 'weekday' });
    expect(parseDigestSettings({ hour: 24 })).toMatchObject({ ok: false, field: 'hour' });
    expect(parseDigestSettings({ timeZone: 'Mars/Base' })).toMatchObject({ ok: false, field: 'timeZone' });
  });
});

describe('digestSlot', () => {
  const on = { ...DEFAULT_DIGEST_SETTINGS, enabled: true, weekday: 1, hour: 9, timeZone: 'Asia/Manila' };
  // Monday 7 Dec 2026, 09:30 in Manila = 01:30 UTC.
  const MON_0930 = Date.UTC(2026, 11, 7, 1, 30);

  it('reads local time in the configured zone', () => {
    expect(localParts(MON_0930, 'Asia/Manila')).toEqual({ date: '2026-12-07', weekday: 1, hour: 9 });
    expect(localParts(MON_0930, 'UTC')).toEqual({ date: '2026-12-07', weekday: 1, hour: 1 });
  });

  it('is due from the chosen hour for the rest of that day, keyed by local date', () => {
    expect(digestSlot(on, MON_0930)).toBe('2026-12-07');
    expect(digestSlot(on, MON_0930 + 10 * 3600000)).toBe('2026-12-07');
    expect(digestSlot(on, MON_0930 - 3600000)).toBeNull();
    expect(digestSlot(on, MON_0930 + 24 * 3600000)).toBeNull();
  });

  it('never fires when turned off', () => {
    expect(digestSlot({ ...on, enabled: false }, MON_0930)).toBeNull();
  });
});

describe('renderWeeklyDigest', () => {
  const base = { workspaceName: 'Acme', recipientName: 'Sam', panelUrl: 'https://app.example.com/?view=stats' };

  it('leads with the headline numbers and escapes names', () => {
    const r = renderWeeklyDigest({ ...base, overview: overview() });
    expect(r.subject).toBe('Acme: 1,240 invitations, 300 said yes this week');
    expect(r.text).toContain('Said yes: 300 (38.5% of replies)');
    expect(r.text).toContain('- Dec <Masterclass>: 900 sent, 250 yes');
    expect(r.text).not.toContain('Unsent');
    expect(r.html).toContain('Dec &lt;Masterclass&gt;');
    expect(r.html).toContain('href="https://app.example.com/?view=stats"');
  });

  it('adds calls and delivery problems only when there are any', () => {
    const plain = renderWeeklyDigest({ ...base, overview: overview() }).text;
    expect(plain).not.toContain('Calls held');
    expect(plain).not.toContain("Couldn't be delivered");
    const busy = renderWeeklyDigest({ ...base, overview: overview({ sessions: 2, attendances: 40, attendanceRate: 62.5, failed: 3 }) }).text;
    expect(busy).toContain('Calls held: 2');
    expect(busy).toContain('Attended: 40 (62.5% of those expected)');
    expect(busy).toContain("Couldn't be delivered: 3");
  });

  it('says so plainly in a quiet week', () => {
    const r = renderWeeklyDigest({
      ...base,
      recipientName: '',
      overview: overview({ invitations: 0 }, { accepted: 0, declined: 0, tentative: 0 }),
    });
    expect(r.subject).toBe('Acme: a quiet week');
    expect(r.text).toMatch(/^Hi there,/);
    expect(r.text).toContain('Nothing was sent for Acme in the last 7 days.');
  });
});
