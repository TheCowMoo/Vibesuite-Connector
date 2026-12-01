import { describe, expect, it } from 'vitest';
import campaignTextModule from '../../public/campaignText.js';
import { sharePercents as serverSharePercents, type CampaignSender } from '../../src/domain/campaign';

const T = campaignTextModule;
const sender = (connectionId: string, share?: number, enabled = true) =>
  ({ connectionId, share, enabled, priority: 5 }) as CampaignSender;

describe('sharePercents', () => {
  it('always adds up to 100', () => {
    const out = T.sharePercents([sender('a'), sender('b'), sender('c')]);
    expect(Object.values(out).reduce((a: number, n) => a + (n as number), 0)).toBe(100);
    expect(out).toEqual({ a: 34, b: 33, c: 33 });
  });

  it('treats shares as weights and skips disabled accounts', () => {
    expect(T.sharePercents([sender('a', 1), sender('b', 2), sender('c', 1), sender('d', 5, false)])).toEqual({ a: 25, b: 50, c: 25 });
  });

  it('matches the server exactly, so the panel and the scheduler agree', () => {
    const cases: CampaignSender[][] = [
      [sender('a'), sender('b'), sender('c')],
      [sender('a', 1), sender('b', 2), sender('c', 1)],
      [sender('a', 0), sender('b', 0)],
      [sender('a', 70), sender('b', 30), sender('c', 0)],
      [sender('a', 1), sender('b', 1), sender('c', 1), sender('d', 1), sender('e', 1), sender('f', 1), sender('g', 1)],
    ];
    for (const senders of cases) expect(T.sharePercents(senders)).toEqual(serverSharePercents(senders));
  });
});

describe('splitLabel', () => {
  it('describes the split in words', () => {
    expect(T.splitLabel([])).toBe('no sending accounts');
    expect(T.splitLabel([sender('a')])).toBe('one account');
    expect(T.splitLabel([sender('a'), sender('b'), sender('c')])).toBe('split evenly');
    expect(T.splitLabel([sender('a', 70), sender('b', 30)])).toBe('custom split 70 / 30');
  });
});

describe('rounds wording', () => {
  it('describes one version, per-version and shared sizes', () => {
    expect(T.roundsDescription('per_account', 300, 1, 24)).toBe('Each account invites up to 300 people, then waits 24 hours before the next round.');
    expect(T.roundsDescription('per_variant', 100, 2, 1)).toBe(
      'Each account sends each of the 2 versions to up to 100 people (up to 200 in total), then waits 1 hour before the next round.',
    );
    expect(T.roundsDescription('per_account', 100, 2, 0)).toBe(
      'Each account invites up to 100 people, shared across 2 versions, then starts the next round right away.',
    );
    expect(T.roundsSizeLabel('per_variant', 3)).toBe('People per version, each round');
  });
});

describe('relative times', () => {
  const now = Date.UTC(2026, 11, 1);
  it('says how long ago', () => {
    expect(T.timeAgo(now - 30_000, now)).toBe('just now');
    expect(T.timeAgo(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(T.timeAgo(now - 86_400_000, now)).toBe('1 day ago');
    expect(T.timeAgo(now - 40 * 86_400_000, now, () => 'long ago')).toBe('long ago');
  });
  it('says how far away', () => {
    expect(T.timeFromNow(now + 3 * 3_600_000, now)).toBe('in 3 hours');
    expect(T.timeFromNow(now - 60_000, now)).toBe('1 minute ago');
    expect(T.timeFromNow(now, now)).toBe('now');
  });
});
