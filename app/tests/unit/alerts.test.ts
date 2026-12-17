import { describe, expect, it } from 'vitest';
import { createAlerter, describeLogCall, type AlertPayload } from '../../src/lib/alerts';

function harness(overrides: { repeatAfterMs?: number; maxPerHour?: number } = {}) {
  const sent: AlertPayload[] = [];
  let clock = Date.parse('2026-12-17T00:00:00Z');
  const alerter = createAlerter({
    service: 'worker',
    now: () => clock,
    send: async (payload) => void sent.push(payload),
    ...overrides,
  });
  return { alerter, sent, advance: (ms: number) => (clock += ms) };
}

describe('createAlerter', () => {
  it('sends an error with the service name and the reason', () => {
    const { alerter, sent } = harness();
    alerter.notify('error', 'sync job failed', 'GHL 401');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ text: '[vibesuite worker] sync job failed: GHL 401', service: 'worker', level: 'error' });
  });

  it('does not repeat the same error inside the window, then says how many it held back', () => {
    const { alerter, sent, advance } = harness({ repeatAfterMs: 600_000 });
    alerter.notify('error', 'sync job failed');
    alerter.notify('error', 'sync job failed');
    alerter.notify('error', 'sync job failed');
    expect(sent).toHaveLength(1);

    advance(600_000);
    alerter.notify('error', 'sync job failed');
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toContain('+2 more errors not sent separately');
  });

  it('still sends a different error straight away', () => {
    const { alerter, sent } = harness();
    alerter.notify('error', 'sync job failed');
    alerter.notify('error', 'campaign tick failed');
    expect(sent.map((p) => p.text)).toEqual([
      '[vibesuite worker] sync job failed',
      '[vibesuite worker] campaign tick failed',
    ]);
  });

  it('stops at the hourly ceiling and resumes afterwards', () => {
    const { alerter, sent, advance } = harness({ maxPerHour: 3 });
    for (let i = 0; i < 10; i += 1) alerter.notify('error', `failure ${i}`);
    expect(sent).toHaveLength(3);
    advance(60 * 60 * 1000);
    alerter.notify('error', 'failure after the hour');
    expect(sent).toHaveLength(4);
    expect(sent[3].text).toContain('+7 more errors');
  });

  it('never throws into the code that logged, even when delivery fails', () => {
    const alerter = createAlerter({
      service: 'api',
      send: async () => {
        throw new Error('webhook down');
      },
    });
    expect(() => alerter.notify('fatal', 'boom')).not.toThrow();
  });

  it('keeps a very long message to a readable length', () => {
    const { alerter, sent } = harness();
    alerter.notify('error', 'x'.repeat(2000));
    expect(sent[0].text.length).toBeLessThan(600);
  });
});

describe('describeLogCall', () => {
  it('reads the usual pino call shapes', () => {
    expect(describeLogCall(['plain message'])).toEqual({ message: 'plain message' });
    expect(describeLogCall([{ err: 'GHL 401', connectionId: 'c1' }, 'sync job failed'])).toEqual({
      message: 'sync job failed',
      detail: 'GHL 401',
    });
    expect(describeLogCall([new Error('boom'), 'crashed'])).toEqual({ message: 'crashed', detail: 'boom' });
    // Nothing but the message and the error text is forwarded: no tokens, emails or ids.
    expect(describeLogCall([{ apiToken: 'secret', email: 'a@b.c' }, 'failed'])).toEqual({ message: 'failed' });
  });
});
