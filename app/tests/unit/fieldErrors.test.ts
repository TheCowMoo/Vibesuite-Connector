import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import fieldErrorsModule from '../../public/fieldErrors.js';
import { zodFieldErrors } from '../../src/lib/fieldErrors';

const { friendlyFieldMessage, resolveFieldErrors } = fieldErrorsModule;

describe('zodFieldErrors', () => {
  it('keys issues by their full dotted path', () => {
    const schema = z.object({
      name: z.string().min(1),
      event: z.object({ start: z.string(), end: z.string() }),
      senders: z.array(z.object({ quota: z.number().int().max(10) })),
    });
    const parsed = schema.safeParse({ name: '', event: { end: 'x' }, senders: [{ quota: 50 }] });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const out = zodFieldErrors(parsed.error);
    expect(Object.keys(out).sort()).toEqual(['event.start', 'name', 'senders.0.quota']);
  });

  it('puts object-level problems under _form', () => {
    const parsed = z.string().safeParse(3);
    if (parsed.success) throw new Error('expected failure');
    expect(Object.keys(zodFieldErrors(parsed.error))).toEqual(['_form']);
  });
});

describe('friendlyFieldMessage', () => {
  it('rewrites zod wording in plain language', () => {
    expect(friendlyFieldMessage('Required')).toBe('This is required.');
    expect(friendlyFieldMessage('String must contain at least 1 character(s)')).toBe("This can't be empty.");
    expect(friendlyFieldMessage('Number must be less than or equal to 1000')).toBe('Use 1000 or less.');
    expect(friendlyFieldMessage('Expected number, received nan')).toBe('Enter a number.');
    expect(friendlyFieldMessage('must be an http(s) link')).toMatch(/https:\/\//);
    expect(friendlyFieldMessage('pick a time slot')).toBe('Pick a time slot.');
  });
});

describe('resolveFieldErrors', () => {
  const map = { name: 'campName', 'event.summary': 'campSummary', 'event.start': 'campStart', event: 'campStart', senders: 'campSenders' };

  it('matches exact paths first, then the longest prefix, in form order', () => {
    const r = resolveFieldErrors(
      { 'senders.1.quota': ['Number must be less than or equal to 10'], 'event.summary': ['Required'], name: ['Required'] },
      map,
    );
    expect(r.fields).toEqual([
      { id: 'campName', message: 'This is required.' },
      { id: 'campSummary', message: 'This is required.' },
      { id: 'campSenders', message: 'Use 10 or less.' },
    ]);
    expect(r.unmatched).toEqual([]);
  });

  it('shows one message per input and reports paths it cannot place', () => {
    const r = resolveFieldErrors({ 'event.timeZone': ['Required'], 'event.start': ['Required'], zoomUserId: ['bad host'] }, map);
    expect(r.fields).toEqual([{ id: 'campStart', message: 'This is required.' }]);
    expect(r.unmatched).toEqual(['Bad host.']);
  });

  it('tolerates missing details', () => {
    expect(resolveFieldErrors(undefined, map)).toEqual({ fields: [], unmatched: [] });
  });
});
