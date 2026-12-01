import { describe, expect, it } from 'vitest';
import summaryModule from '../../public/campaignSummary.js';

const { buildSendSummary } = summaryModule;

const NOW = Date.UTC(2026, 11, 1, 0, 0);
const base = {
  id: 'c1',
  name: 'Dec webinar',
  status: 'draft',
  listId: 'l1',
  segments: [] as string[],
  event: { summary: 'Masterclass', start: '2026-12-10T06:00:00Z', end: '2026-12-10T07:00:00Z' },
  senders: [{ connectionId: 'a', enabled: true }],
};
const ctx = {
  now: NOW,
  fmt: (v: unknown) => `<${v}>`,
  listName: 'Leads',
  senderNames: ['ann@x.com'],
  plan: { total: 120, dailyCapacity: 60, finishDate: '2026-12-02', shortfall: 0 },
};

const value = (s: { rows: [string, string][] }, label: string) => s.rows.find((r) => r[0] === label)?.[1];

describe('buildSendSummary', () => {
  it('summarises who, how many, what and from where', () => {
    const s = buildSendSummary(base, ctx);
    expect(s.blocked).toBe(false);
    expect(s.title).toBe('Ready to send to 120 people?');
    expect(s.okLabel).toBe('Send 120 invitations');
    expect(value(s, 'Who')).toBe('Leads — everyone on the list');
    expect(value(s, 'Sent from')).toBe('ann@x.com');
    expect(value(s, 'Pace')).toBe('about 60 a day, done by <2026-12-02>');
    expect(s.warnings).toEqual([]);
  });

  it('names the chosen groups, versions and rounds', () => {
    const s = buildSendSummary(
      {
        ...base,
        segments: ['VIP', 'Cold', 'Warm'],
        copyVariants: [{ id: 'A' }, { id: 'B' }],
        eventBatchSize: 50,
        batchDelayMinutes: 120,
      },
      { ...ctx, senderNames: ['a@x.com', 'b@x.com'] },
    );
    expect(value(s, 'Who')).toBe('Leads — VIP, Cold and Warm');
    expect(value(s, 'Sent from')).toBe('a@x.com and b@x.com');
    expect(value(s, 'A/B test')).toBe('2 versions, split evenly');
    expect(value(s, 'Rounds')).toBe('Up to 50 per round, 2 h apart');
  });

  it('blocks an empty audience or no sending account', () => {
    expect(buildSendSummary(base, { ...ctx, plan: { total: 0 } }).blocked).toBe(true);
    const s = buildSendSummary(base, { ...ctx, senderNames: [] });
    expect(s.blocked).toBe(true);
    expect(s.okLabel).toBe('');
    expect(s.title).toMatch(/can’t send yet/);
  });

  it('warns about past events, shortfalls, late finishes, repeats and skipped schedules', () => {
    const s = buildSendSummary(
      {
        ...base,
        status: 'scheduled',
        scheduledStartAt: NOW + 86400000,
        includeAlreadyInvited: true,
        sendByAt: NOW + 3600000,
        event: { ...base.event, start: '2026-11-30T00:00:00Z' },
      },
      { ...ctx, plan: { ...ctx.plan, shortfall: 20 } },
    );
    const text = s.warnings.join('\n');
    expect(text).toMatch(/event time is in the past/);
    expect(text).toMatch(/only 100 of 120/);
    expect(text).toMatch(/finish after the event starts/);
    expect(text).toMatch(/second invitation/);
    expect(text).toMatch(/skips the schedule/);
    expect(s.blocked).toBe(false);
  });
});
