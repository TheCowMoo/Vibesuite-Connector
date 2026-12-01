import type { StatsOverview } from './statsOverview';

/**
 * Weekly results email for client stakeholders (view-only members, optionally admins too).
 * Pure: settings parsing, "is it due", and rendering. Sending and scheduling live in weeklyDigestRun.
 */

export interface DigestSettings {
  enabled: boolean;
  /** 0 = Sunday … 6 = Saturday, in `timeZone`. */
  weekday: number;
  /** Local hour (0–23) on that day from which the email may go out. */
  hour: number;
  timeZone: string;
  /** Also send to owners and admins, not only view-only members. */
  includeAdmins: boolean;
}

export const DEFAULT_DIGEST_SETTINGS: DigestSettings = {
  enabled: false,
  weekday: 1,
  hour: 9,
  timeZone: 'UTC',
  includeAdmins: false,
};

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Accepts partial or junk input and returns complete, valid settings, or an error message. */
export function parseDigestSettings(
  input: unknown,
  base: DigestSettings = DEFAULT_DIGEST_SETTINGS,
): { ok: true; value: DigestSettings } | { ok: false; error: string; field: keyof DigestSettings } {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: DigestSettings = { ...base };

  if (b.enabled !== undefined) out.enabled = Boolean(b.enabled);
  if (b.includeAdmins !== undefined) out.includeAdmins = Boolean(b.includeAdmins);
  if (b.weekday !== undefined) {
    const n = Number(b.weekday);
    if (!Number.isInteger(n) || n < 0 || n > 6) return { ok: false, error: 'pick a day of the week', field: 'weekday' };
    out.weekday = n;
  }
  if (b.hour !== undefined) {
    const n = Number(b.hour);
    if (!Number.isInteger(n) || n < 0 || n > 23) return { ok: false, error: 'pick an hour between 0 and 23', field: 'hour' };
    out.hour = n;
  }
  if (b.timeZone !== undefined) {
    const z = String(b.timeZone).trim() || 'UTC';
    if (!isValidTimeZone(z)) return { ok: false, error: 'that time zone is not recognised', field: 'timeZone' };
    out.timeZone = z;
  }
  return { ok: true, value: out };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local calendar date, weekday and hour of `now` in `zone`. */
export function localParts(now: number, zone: string): { date: string; weekday: number; hour: number } {
  const parts: Record<string, string> = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  })
    .formatToParts(new Date(now))
    .forEach((p) => { parts[p.type] = p.value; });
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: Math.max(0, WEEKDAYS.indexOf(parts.weekday)),
    hour: Number(parts.hour) % 24,
  };
}

/**
 * The send-slot key if the digest is due right now, else null. The key (the local date of the send
 * day) is what makes it once-a-week: the runner claims it with SET NX, so several workers, restarts
 * or an hourly tick cannot send twice. Due all day after `hour`, so a worker that was down at 9:00
 * still sends at 11:00 rather than skipping the week.
 */
export function digestSlot(settings: DigestSettings, now: number): string | null {
  if (!settings.enabled) return null;
  const p = localParts(now, settings.timeZone);
  if (p.weekday !== settings.weekday || p.hour < settings.hour) return null;
  return p.date;
}

export interface DigestEmailInput {
  workspaceName: string;
  recipientName?: string;
  overview: StatsOverview;
  panelUrl: string;
}

export interface RenderedDigest {
  subject: string;
  html: string;
  text: string;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const n = (v: number): string => Math.round(v || 0).toLocaleString('en-US');

export function renderWeeklyDigest(input: DigestEmailInput): RenderedDigest {
  const o = input.overview;
  const t = o.totals;
  const r = o.rsvp;
  const name = (input.recipientName || '').trim() || 'there';
  const quiet = !t.invitations && !t.sessions && !(r.accepted + r.tentative + r.declined);

  const subject = quiet
    ? `${input.workspaceName}: a quiet week`
    : `${input.workspaceName}: ${n(t.invitations)} invitations, ${n(r.accepted)} said yes this week`;

  const lines: Array<[string, string]> = [
    ['Invitations sent', n(t.invitations)],
    ['Said yes', `${n(r.accepted)} (${t.acceptanceRate}% of replies)`],
    ['Said maybe', n(r.tentative)],
    ['Said no', n(r.declined)],
    ['No reply yet', n(r.noResponse)],
  ];
  if (t.sessions) {
    lines.push(['Calls held', n(t.sessions)]);
    lines.push(['Attended', `${n(t.attendances)} (${t.attendanceRate}% of those expected)`]);
  }
  if (t.failed) lines.push(["Couldn't be delivered", n(t.failed)]);

  const top = o.topCampaigns.filter((c) => c.sent > 0).slice(0, 3);

  const text = [
    `Hi ${name},`,
    '',
    quiet
      ? `Nothing was sent for ${input.workspaceName} in the last 7 days.`
      : `Here is how ${input.workspaceName} did in the last 7 days.`,
    '',
    ...lines.map(([k, v]) => `${k}: ${v}`),
    ...(top.length
      ? ['', 'Top campaigns:', ...top.map((c) => `- ${c.name}: ${n(c.sent)} sent, ${n(c.accepted)} yes`)]
      : []),
    '',
    `See the full numbers: ${input.panelUrl}`,
    '',
    'You get this email because you are a member of this workspace. An admin can turn it off on the Team page.',
  ].join('\n');

  const row = ([k, v]: [string, string]) =>
    `<tr><td style="padding:6px 0;color:#5B6478">${esc(k)}</td>` +
    `<td style="padding:6px 0;text-align:right;font-weight:700;color:#1A1F36">${esc(v)}</td></tr>`;

  const html =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1A1F36;max-width:560px">' +
    `<p>Hi ${esc(name)},</p>` +
    `<p>${quiet
      ? `Nothing was sent for <strong>${esc(input.workspaceName)}</strong> in the last 7 days.`
      : `Here is how <strong>${esc(input.workspaceName)}</strong> did in the last 7 days.`}</p>` +
    `<table style="width:100%;border-collapse:collapse;border-top:1px solid #E3E6EF;border-bottom:1px solid #E3E6EF">${lines.map(row).join('')}</table>` +
    (top.length
      ? '<p style="margin-top:18px;font-weight:700">Top campaigns</p><ul style="padding-left:18px;margin:0">' +
        top.map((c) => `<li>${esc(c.name)}: ${n(c.sent)} sent, ${n(c.accepted)} yes</li>`).join('') +
        '</ul>'
      : '') +
    `<p style="margin-top:20px"><a href="${esc(input.panelUrl)}" style="background:#0D163D;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block">See the full numbers</a></p>` +
    '<p style="color:#8A93A6;font-size:12px;margin-top:24px">You get this email because you are a member of this workspace. An admin can turn it off on the Team page.</p>' +
    '</div>';

  return { subject, html, text };
}
