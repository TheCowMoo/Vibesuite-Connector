export interface SenderClaim {
  campaignId: string;
  campaignPriority: number;
  createdAt: number;
  queued: number;
}

/** Highest campaign priority first, then the oldest campaign. Deterministic. */
export function orderClaims(claims: SenderClaim[]): SenderClaim[] {
  return [...claims].sort((a, b) => {
    if (b.campaignPriority !== a.campaignPriority) return b.campaignPriority - a.campaignPriority;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    if (a.campaignId === b.campaignId) return 0;
    return a.campaignId < b.campaignId ? -1 : 1;
  });
}

/**
 * Split a mailbox's allowance across the campaigns it is serving. Every campaign with
 * work gets an equal slice first (so a big high-priority campaign cannot starve the
 * rest), then leftover capacity flows back down the priority order.
 */
export function allocateBatch(allowance: number, claims: SenderClaim[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (allowance <= 0 || !claims.length) return out;

  const ordered = orderClaims(claims);
  const fair = Math.floor(allowance / ordered.length);
  let left = allowance;

  for (const c of ordered) {
    const take = Math.max(0, Math.min(c.queued, fair, left));
    out[c.campaignId] = take;
    left -= take;
  }

  for (const c of ordered) {
    if (left <= 0) break;
    const room = Math.max(0, Math.min(c.queued - out[c.campaignId], left));
    if (room > 0) {
      out[c.campaignId] += room;
      left -= room;
    }
  }
  return out;
}

export interface ReadinessInput {
  enabled: boolean;
  inWindow: boolean;
  coolingUntil?: number;
  now: number;
  capToday: number;
  sentToday: number;
  /**
   * Treat the send window as open.
   *
   * Used by the one-off invitation path: that is an explicit operator action, not automated pacing,
   * so a window whose job is to spread a bulk send should not block it. Daily caps and cooldowns
   * still apply — this only relaxes the *hours* check.
   */
  ignoreWindow?: boolean;
}

export interface Readiness {
  ready: boolean;
  reason?: string;
  allowance: number;
}

/** Can this mailbox send right now, and how much? One blast is capped by the daily headroom. */
export function senderReadiness(input: ReadinessInput): Readiness {
  if (!input.enabled) return { ready: false, allowance: 0, reason: 'paused' };
  if (input.coolingUntil && input.coolingUntil > input.now) return { ready: false, allowance: 0, reason: 'cooling down' };
  if (!input.inWindow && !input.ignoreWindow) return { ready: false, allowance: 0, reason: 'outside send window' };

  const allowance = Math.max(0, input.capToday - input.sentToday);
  if (allowance <= 0) return { ready: false, allowance: 0, reason: 'daily cap reached' };
  return { ready: true, allowance };
}

export function dueForNextBatch(lastSentAt: number | undefined, minDelayMs: number | undefined, now: number): boolean {
  if (!minDelayMs || !lastSentAt) return true;
  return now - lastSentAt >= minDelayMs;
}

export interface BatchGateCampaign {
  eventBatchSize?: number;
  /** Legacy campaign-wide gate, used only until each sender has its own timer. */
  nextBatchAt?: number;
}

export interface BatchGateSender {
  nextBatchAt?: number;
}

/**
 * The timestamp that gates one sender's batched round.
 *
 * A sender's own timer always wins. The campaign-level `nextBatchAt` is a read-only fallback for
 * campaigns created before per-account timers existed, so deployment does not accidentally send an
 * early extra round.
 */
export function senderBatchAt(camp: BatchGateCampaign, sender: BatchGateSender): number | undefined {
  if (!camp.eventBatchSize) return undefined;
  return sender.nextBatchAt ?? camp.nextBatchAt;
}

export function senderBatchDue(camp: BatchGateCampaign, sender: BatchGateSender, now: number): boolean {
  const at = senderBatchAt(camp, sender);
  return at === undefined || at <= now;
}

/** Random pacing between batches: [minDelay, 1.5 × minDelay], never above 15 minutes. */
export function jitterDelay(minDelayMs: number | undefined, rand: () => number = Math.random): number {
  const base = Math.max(0, minDelayMs ?? 0);
  if (base <= 0) return 0;
  const extra = Math.floor(base * 0.5 * Math.max(0, Math.min(1, rand())));
  return Math.min(base + extra, 15 * 60 * 1000);
}

export interface SenderProgressInput {
  enabled: boolean;
  /** The Sending accounts profile switch. It is separate from the campaign row switch. */
  profileEnabled?: boolean;
  /** False when the Google connection is missing or no longer active. */
  connected?: boolean;
  cooling: boolean;
}

/** Can this mailbox make progress at all, ignoring temporary window/cap waits? */
export function senderCanProgress(input: SenderProgressInput): boolean {
  return input.enabled && input.profileEnabled !== false && input.connected !== false && !input.cooling;
}

/** A mailbox that cannot make progress right now, so its queued work should move. */
export function isStranded(input: SenderProgressInput & { queueLength: number }): boolean {
  return input.queueLength > 0 && !senderCanProgress(input);
}

export interface SendSkip {
  connectionId: string;
  sent: number;
  failed: number;
  reason?: string;
}

/** Explain a batch that sent nothing, using the same per-sender reasons the UI shows. */
export function blockedSendReasons(
  outcomes: SendSkip[],
): Array<{ connectionId: string; reason: string }> {
  return outcomes
    .filter((outcome) => outcome.sent === 0 && outcome.failed === 0 && outcome.reason)
    .map((outcome) => ({ connectionId: outcome.connectionId, reason: outcome.reason as string }));
}
