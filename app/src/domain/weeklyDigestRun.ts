import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { getUser } from './authStore';
import { sendSystemEmail } from './systemEmail';
import { collectStatsOverview } from './statsCollect';
import { currentWorkspaceId, runInWorkspace } from './workspaceContext';
import { DEFAULT_WORKSPACE_ID } from './workspace';
import { listAllWorkspaces, listWorkspaceMembers, getWorkspace } from './workspaceStore';
import {
  DEFAULT_DIGEST_SETTINGS,
  digestSlot,
  parseDigestSettings,
  renderWeeklyDigest,
  type DigestSettings,
} from './weeklyDigest';

const SLOT_TTL_SECONDS = 8 * 24 * 3600;

function workspaceIdOrDefault(): string {
  return currentWorkspaceId() || DEFAULT_WORKSPACE_ID;
}

export async function getDigestSettings(): Promise<DigestSettings> {
  const raw = await redis.get(REDIS_KEYS.workspaceDigestSettings(workspaceIdOrDefault()));
  if (!raw) return { ...DEFAULT_DIGEST_SETTINGS };
  try {
    const parsed = parseDigestSettings(JSON.parse(raw));
    return parsed.ok ? parsed.value : { ...DEFAULT_DIGEST_SETTINGS };
  } catch {
    return { ...DEFAULT_DIGEST_SETTINGS };
  }
}

export async function saveDigestSettings(settings: DigestSettings): Promise<void> {
  await redis.set(REDIS_KEYS.workspaceDigestSettings(workspaceIdOrDefault()), JSON.stringify(settings));
}

export interface DigestRecipient {
  email: string;
  name?: string;
}

/** Active members who should get the email: view-only members, plus owners/admins when asked. */
export async function digestRecipients(workspaceId: string, includeAdmins: boolean): Promise<DigestRecipient[]> {
  const members = await listWorkspaceMembers(workspaceId);
  const wanted = members.filter((m) =>
    m.role === 'viewer' || (includeAdmins && (m.role === 'owner' || m.role === 'admin')),
  );
  const users = await Promise.all(wanted.map((m) => getUser(m.userId)));
  return users
    .filter((u): u is NonNullable<typeof u> => Boolean(u && u.status === 'active' && u.email))
    .map((u) => ({ email: u.email, name: u.name }));
}

export interface DigestSendResult {
  sent: number;
  failed: number;
  recipients: number;
  failures: Array<{ to: string; detail?: string }>;
}

/** Collect the last 7 days for the current workspace and email it to `recipients`. */
export async function sendDigest(recipients: DigestRecipient[], now = Date.now()): Promise<DigestSendResult> {
  const workspaceId = workspaceIdOrDefault();
  const workspace = await getWorkspace(workspaceId);
  const overview = await collectStatsOverview(7, now);
  const panelUrl = `${env.OAUTH_BASE_URL.replace(/\/$/, '')}/?view=stats`;

  const result: DigestSendResult = { sent: 0, failed: 0, recipients: recipients.length, failures: [] };
  for (const to of recipients) {
    const rendered = renderWeeklyDigest({
      workspaceName: workspace?.name || 'Your workspace',
      recipientName: to.name,
      overview,
      panelUrl,
    });
    const res = await sendSystemEmail({
      to: to.email,
      name: to.name,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      source: 'vibesuite weekly results',
      webhookPayload: {
        type: 'weekly_results',
        workspaceId,
        email: to.email,
        name: to.name,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      },
    });
    if (res.ok) result.sent += 1;
    else {
      result.failed += 1;
      result.failures.push({ to: to.email, detail: res.detail });
    }
  }
  return result;
}

/**
 * One scheduler pass: for each active workspace whose digest is due, claim this week's slot and
 * send. The claim comes first, so a crash mid-send skips that week rather than double-sending.
 */
export async function runDigestTick(now = Date.now()): Promise<{ workspaces: number; sent: number }> {
  const workspaces = (await listAllWorkspaces()).filter((w) => w.status === 'active');
  let sentWorkspaces = 0;
  let sent = 0;

  for (const ws of workspaces) {
    await runInWorkspace({ workspaceId: ws.id, role: 'owner' }, async () => {
      const settings = await getDigestSettings();
      const slot = digestSlot(settings, now);
      if (!slot) return;

      const claimed = await redis.set(REDIS_KEYS.workspaceDigestSent(ws.id, slot), String(now), 'EX', SLOT_TTL_SECONDS, 'NX');
      if (claimed !== 'OK') return;

      const recipients = await digestRecipients(ws.id, settings.includeAdmins);
      if (!recipients.length) return;

      try {
        const res = await sendDigest(recipients, now);
        sentWorkspaces += 1;
        sent += res.sent;
        logger.info({ workspaceId: ws.id, slot, sent: res.sent, failed: res.failed }, 'weekly results email sent');
      } catch (err) {
        logger.error({ workspaceId: ws.id, err: (err as Error).message }, 'weekly results email failed');
      }
    });
  }
  return { workspaces: sentWorkspaces, sent };
}
