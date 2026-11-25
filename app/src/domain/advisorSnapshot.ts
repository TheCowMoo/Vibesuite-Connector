import type { VerificationSummary } from './emailVerificationPolicy';
import type { StatsOverview } from './statsOverview';
import type { CopyPatterns } from './copyPatterns';

export interface MailboxSnapshot {
  label: string;
  enabled: boolean;
  mode: string;
  dailyCap: number;
  minDelayMs?: number;
  window: { startHour: number; endHour: number; days: number[]; timeZone: string };
  ramp?: { startDailyCap: number; incrementPerDay: number; maxDailyCap: number; startDate: string };
  capToday: number;
  sentToday: number;
  failedToday: number;
  sentThisHour: number;
  errorStreak: number;
  cooling: boolean;
  cooldownUntil?: number;
  history: Array<{ date: string; sent: number; failed: number }>;
}

export interface CampaignSnapshot {
  label: string;
  status: string;
  spread: string;
  mailboxes: number;
  invited: number;
  queued: number;
  sent: number;
  failed: number;
  accepted: number;
  declined: number;
  tentative: number;
  noResponse: number;
  attended: number;
  noShow: number;
  failedRate: number;
  rsvpRate: number;
  acceptanceRate: number;
  /** Yes ÷ (Yes + Maybe) — the campaign KPI shown in the panel. */
  responseRate: number;
  attendanceRate: number;
  hasAttendance: boolean;
  /** Optional latest stop-by time; lets the advisor warn about a deadline at risk. */
  sendByAt?: number;
  /** Pre-send GHL mailbox verification for this campaign's audience. */
  verification: VerificationSummary;
}

/** One mailbox in the selected Statistics period. Labels only — never names or email addresses. */
export interface PeriodMailboxSnapshot {
  label: string;
  invited: number;
  sent: number;
  failed: number;
  accepted: number;
  declined: number;
  tentative: number;
  noResponse: number;
  attended: number;
  noShow: number;
}

/** One top campaign in the selected Statistics period. The real id/name stay server-side. */
export interface PeriodCampaignSnapshot {
  label: string;
  status: string;
  sent: number;
  failed: number;
  failedRate: number;
  accepted: number;
  tentative: number;
  responseRate: number;
  attended: number;
  verification?: VerificationSummary;
}

/**
 * The Statistics period, reduced to aggregates the model is allowed to see.
 * `totals.pending` and `totals.failed` are current state, not windowed, exactly like the dashboard.
 */
export interface AdvisorPeriod {
  days: number;
  start: number;
  end: number;
  stats: {
    hasActivity: boolean;
    totals: StatsOverview['totals'];
    rsvp: StatsOverview['rsvp'];
    verification: VerificationSummary;
    daily: StatsOverview['daily'];
    byMailbox: PeriodMailboxSnapshot[];
    topCampaigns: PeriodCampaignSnapshot[];
  };
  copyPatterns: CopyPatterns | null;
}

export interface AdvisorSnapshot {
  generatedAt: number;
  settings: {
    tickIntervalMs: number;
    defaultDailyCap: number;
    defaultMinDelayMs: number;
    cooldownOnErrors: number;
    cooldownHours: number;
  };
  mailboxes: MailboxSnapshot[];
  campaigns: CampaignSnapshot[];
  /** Selected Statistics window. Absent on analyses stored before period-aware snapshots existed. */
  period?: AdvisorPeriod;
}

export function mailboxLabel(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Account ${out}`;
}

export function campaignLabel(index: number): string {
  return `Campaign ${Math.max(0, Math.floor(index)) + 1}`;
}

/**
 * The auditable answer to "what exactly did we send the model?".
 * Rendered in the Advisor tab next to the analysis.
 */
export const SNAPSHOT_APPENDIX: Array<{ field: string; included: boolean; note: string }> = [
  { field: 'How much each account is allowed to send (limits, warm-up, sending hours)', included: true, note: 'Needed to judge how much more you can send.' },
  { field: "Today's totals per account (sent, this hour, failures, whether it is resting)", included: true, note: 'Totals only — nothing per person.' },
  { field: 'The last 14 days of daily send and failure totals per account', included: true, note: 'Daily totals; nothing per person.' },
  { field: 'Campaign totals, reply rates, failed-send rate and pre-send email-verification counts', included: true, note: 'Totals per campaign.' },
  { field: "The selected Statistics period's totals: invitations, replies, attendance, no-shows and verification", included: true, note: 'Aggregates for the chosen 7, 30 or 90 days, labelled the same way as the rest of the snapshot.' },
  { field: 'Copy patterns (which writing features appeared alongside higher reply rates)', included: true, note: 'Historical feature labels, aggregate rates and sample sizes only — never the subject lines or descriptions themselves.' },
  { field: 'Account identity (email address, display name, domain)', included: false, note: 'Replaced with "Account A", "Account B", and so on.' },
  { field: 'Campaign, contact list and video call names; event titles and text', included: false, note: 'Replaced with "Campaign 1", "Campaign 2"; your own wording is never sent.' },
  { field: "People's emails, names, phone numbers, or individual replies", included: false, note: 'Never leaves your server.' },
  { field: 'What is inside your contact lists and how they were grouped', included: false, note: 'Never leaves your server.' },
  { field: 'Passwords, API keys, and login tokens', included: false, note: 'Never leaves your server.' },
];
