/**
 * Optional error alerts: when ALERT_WEBHOOK_URL is set, every error-level log line is also posted
 * there as `{ text, service, level, time }`. `text` is what Slack and most chat webhooks display;
 * a GoHighLevel or Zapier webhook can use the other fields.
 *
 * Errors come in bursts (one bad GHL token fails every contact in a batch), so the same message is
 * sent at most once per interval and there is a ceiling on alerts per hour. A count of what was
 * held back is added to the next alert, so a quiet channel never hides an ongoing problem.
 *
 * Pure: the caller supplies the clock and the sender, so the throttling can be tested directly.
 */
export interface AlertPayload {
  text: string;
  service: string;
  level: 'error' | 'fatal';
  time: string;
}

export interface AlerterOptions {
  service: string;
  send: (payload: AlertPayload) => Promise<unknown>;
  now?: () => number;
  /** The same message is not repeated within this window. */
  repeatAfterMs?: number;
  /** Hard ceiling across all messages per hour. */
  maxPerHour?: number;
}

export interface Alerter {
  notify(level: 'error' | 'fatal', message: string, detail?: string): void;
}

const MAX_TEXT = 500;

export function createAlerter(options: AlerterOptions): Alerter {
  const now = options.now ?? Date.now;
  const repeatAfterMs = options.repeatAfterMs ?? 10 * 60 * 1000;
  const maxPerHour = options.maxPerHour ?? 20;
  const lastSent = new Map<string, number>();
  let sentThisHour: number[] = [];
  let heldBack = 0;

  return {
    notify(level, message, detail) {
      const at = now();
      const key = message.slice(0, 200);

      const previous = lastSent.get(key);
      sentThisHour = sentThisHour.filter((t) => at - t < 60 * 60 * 1000);
      if ((previous !== undefined && at - previous < repeatAfterMs) || sentThisHour.length >= maxPerHour) {
        heldBack += 1;
        return;
      }

      // Keep the bookkeeping from growing without bound on a long-lived process.
      if (lastSent.size > 500) lastSent.clear();
      lastSent.set(key, at);
      sentThisHour.push(at);

      let text = `[vibesuite ${options.service}] ${message}`;
      if (detail) text += `: ${detail}`;
      if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}…`;
      if (heldBack > 0) {
        text += ` (+${heldBack} more error${heldBack === 1 ? '' : 's'} not sent separately)`;
        heldBack = 0;
      }

      // An alert that cannot be delivered must never break, or re-enter, the code that logged it.
      options
        .send({ text, service: options.service, level, time: new Date(at).toISOString() })
        .catch(() => undefined);
    },
  };
}

/** Pull the human-readable parts out of a pino call: `log.error({ err }, 'message')`. */
export function describeLogCall(args: unknown[]): { message: string; detail?: string } {
  const [first, second] = args;
  if (typeof first === 'string') return { message: first };
  const message = typeof second === 'string' ? second : 'error';
  if (first instanceof Error) return { message, detail: first.message };
  if (first && typeof first === 'object') {
    const err = (first as { err?: unknown }).err;
    if (typeof err === 'string') return { message, detail: err };
    if (err instanceof Error) return { message, detail: err.message };
  }
  return { message };
}
