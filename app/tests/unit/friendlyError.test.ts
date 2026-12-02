import { describe, expect, it } from 'vitest';
import friendlyErrorModule from '../../public/friendlyError.js';

const { friendlyError, SESSION_ENDED, VIEW_ONLY, OFFLINE, SERVER_TROUBLE, FORM_PROBLEM } = friendlyErrorModule;

describe('friendlyError', () => {
  it('explains network failures and expired sessions', () => {
    expect(friendlyError(0, '')).toBe(OFFLINE);
    expect(friendlyError(401, 'not authenticated')).toBe(SESSION_ENDED);
    expect(friendlyError(401, '')).toBe(SESSION_ENDED);
  });

  it('tells viewers they are view-only, and others they lack permission', () => {
    expect(friendlyError(403, 'insufficient role', { role: 'viewer' })).toBe(VIEW_ONLY);
    expect(friendlyError(403, 'viewer access is read-only', { role: 'viewer' })).toBe(VIEW_ONLY);
    expect(friendlyError(403, 'insufficient role', { role: 'member' })).toMatch(/don't have permission/);
  });

  it('hides server internals', () => {
    expect(friendlyError(500, 'Cannot read properties of undefined')).toBe(SERVER_TROUBLE);
    expect(friendlyError(503, 'redis unavailable')).toBe(SERVER_TROUBLE);
    expect(friendlyError(400, '')).toBe(SERVER_TROUBLE);
  });

  it('rewrites "not found" messages', () => {
    expect(friendlyError(404, 'campaign not found')).toBe("We couldn't find that campaign. It may have been deleted.");
    expect(friendlyError(404, 'connection not found')).toBe("We couldn't find that Google account. It may have been deleted.");
    expect(friendlyError(404, 'invite not found or expired')).toBe(
      "We couldn't find that invite. It may have been deleted or expired.",
    );
    expect(friendlyError(404, 'not found')).toBe("We couldn't find that. It may have been deleted.");
  });

  it('translates known jargon', () => {
    expect(friendlyError(400, 'connectionId is required')).toBe('Choose a Google account first.');
    expect(friendlyError(400, 'invalid or expired state')).toMatch(/sign-in link expired/);
    expect(friendlyError(400, 'list has no segmentation result — run Segment first')).toBe('Sort this list into groups first.');
  });

  it('falls back to a generic form message for developer-facing validation text', () => {
    expect(friendlyError(400, 'invalid campaign')).toBe(FORM_PROBLEM);
    expect(friendlyError(400, 'personKey is required')).toBe(FORM_PROBLEM);
    expect(friendlyError(400, 'totalBytes must be a positive integer')).toBe(FORM_PROBLEM);
  });

  it('calls the CRM Vibesuite, whatever the server says', () => {
    expect(friendlyError(400, 'GHL wallet has no email-verification credits')).toBe('Vibesuite wallet has no email-verification credits.');
    expect(friendlyError(400, 'no GoHighLevel contact found for this email')).toBe('No Vibesuite contact found for this email.');
    expect(friendlyErrorModule.brand('GHLX stays, GHL goes')).toBe('GHLX stays, Vibesuite goes');
  });

  it('keeps readable messages but makes them proper sentences', () => {
    expect(friendlyError(400, 'pick a contact list first')).toBe('Pick a contact list first.');
    expect(friendlyError(429, 'too many attempts — try again later')).toBe('Too many attempts — try again later.');
    expect(friendlyError(400, 'AI not configured. Set it in Settings → AI.')).toBe('AI not configured. Set it in Settings → AI.');
    expect(friendlyError(400, 'the selected Google account is not available in this workspace')).toBe(
      'The selected Google account is not available in this workspace.',
    );
  });
});
