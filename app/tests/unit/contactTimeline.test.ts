import { describe, expect, it } from 'vitest';
import timelineModule from '../../public/contactTimeline.js';
import { appendGhlSync, parseGhlSyncLog } from '../../src/domain/ghlSyncLog';

const { buildContactTimeline, explainError } = timelineModule;
const titles = (row: object) => buildContactTimeline(row).map((s: { title: string }) => s.title);

describe('buildContactTimeline', () => {
  it('tells the full story in time order', () => {
    const steps = buildContactTimeline({
      sendStatus: 'sent',
      sentAt: 100,
      senderName: 'ann@x.com',
      variant: 'B',
      verification: { result: 'deliverable', checkedAt: 50 },
      rsvpHistory: [
        { status: 'needsAction', at: 110, initial: true },
        { status: 'accepted', at: 200 },
      ],
      ghlSync: [{ at: 205, rsvp: 'accepted', ok: true, contactFound: true, webhook: true }],
      zoom: 'attended',
      joinedAt: new Date(300).toISOString(),
      durationSec: 2700,
    });
    expect(steps.map((s: { title: string }) => s.title)).toEqual([
      'Email address checked',
      'Invitation sent',
      'Replied Yes',
      'GoHighLevel updated (Yes)',
      'Joined the call',
    ]);
    expect(steps[1].detail).toBe('From ann@x.com, version B');
    expect(steps[3].detail).toBe('Contact tagged, webhook sent.');
    expect(steps[4].detail).toBe('Stayed 45 min.');
  });

  it('explains send and GoHighLevel failures in plain words', () => {
    const steps = buildContactTimeline({
      sendStatus: 'failed',
      sendError: 'invalid_grant',
      ghlSync: [{ at: 5, rsvp: 'declined', ok: false, error: 'Request failed with status code 401' }],
    });
    expect(steps.find((s: { title: string }) => s.title === "Invitation didn't go through").detail).toMatch(/Reconnect this Google account/);
    expect(steps.find((s: { tone: string }) => s.tone === 'bad' && /GoHighLevel/.test(s.title as string)).detail).toMatch(/rejected the sign-in/);
  });

  it('flags a missing GoHighLevel contact, softer when the webhook still went', () => {
    const withHook = buildContactTimeline({ sendStatus: 'sent', ghlSync: [{ at: 1, rsvp: 'accepted', ok: true, contactFound: false, webhook: true }] });
    const noHook = buildContactTimeline({ sendStatus: 'sent', ghlSync: [{ at: 1, rsvp: 'accepted', ok: true, contactFound: false, webhook: false }] });
    const pick = (s: Array<{ title: string; tone: string }>) => s.find((x) => x.title.startsWith('No GoHighLevel contact'));
    expect(pick(withHook)?.tone).toBe('warn');
    expect(pick(noHook)?.tone).toBe('bad');
  });

  it('covers waiting, no reply, no-shows and walk-ins', () => {
    expect(titles({ sendStatus: 'pending' })).toEqual(['Waiting to be invited']);
    expect(titles({ sendStatus: 'sent', sentAt: 1, zoom: 'didnt_join' })).toEqual(['Invitation sent', 'No reply yet', "Didn't join the call"]);
    expect(titles({ walkIn: true, sendStatus: 'walk_in', zoom: 'walk_in', durationSec: 30 })).toEqual(['Not on the invite list', 'Joined the call']);
  });

  it('labels a reply that was already there when tracking began', () => {
    expect(titles({ sendStatus: 'sent', sentAt: 1, rsvpHistory: [{ status: 'tentative', at: 2, initial: true }] })).toEqual([
      'Invitation sent',
      'Reply was Maybe when tracking began',
    ]);
  });

  it('passes unknown errors through', () => {
    expect(explainError('calendar is full')).toBe('calendar is full');
    expect(explainError('')).toBe('Unknown error.');
  });
});

describe('ghlSyncLog', () => {
  it('keeps the newest entries and trims long errors', () => {
    let log = parseGhlSyncLog(undefined);
    for (let i = 0; i < 12; i++) log = appendGhlSync(log, { at: i, rsvp: 'accepted', ok: true });
    expect(log).toHaveLength(10);
    expect(log[0].at).toBe(2);
    const failed = appendGhlSync([], { at: 1, rsvp: 'declined', ok: false, error: 'x'.repeat(500) });
    expect(failed[0].error).toHaveLength(200);
  });

  it('ignores junk', () => {
    expect(parseGhlSyncLog('not json')).toEqual([]);
    expect(parseGhlSyncLog('[{"at":"x"},{"at":1,"ok":true,"rsvp":"accepted"}]')).toHaveLength(1);
  });
});
