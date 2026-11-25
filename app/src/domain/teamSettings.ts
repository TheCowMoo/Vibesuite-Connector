import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { currentWorkspaceId } from './workspaceContext';

export interface TeamSettings {
  inviteWebhookUrl?: string;
}

function teamSettingsKey(): string {
  const workspaceId = currentWorkspaceId();
  return workspaceId ? REDIS_KEYS.workspaceTeamSettings(workspaceId) : REDIS_KEYS.teamSettings();
}

export async function getTeamSettings(): Promise<TeamSettings> {
  const workspaceId = currentWorkspaceId();
  let raw = await redis.get(teamSettingsKey());
  if (!raw && workspaceId === 'default') raw = await redis.get(REDIS_KEYS.teamSettings());
  if (!raw) return {};
  try {
    return JSON.parse(raw) as TeamSettings;
  } catch {
    return {};
  }
}

export async function saveTeamSettings(s: TeamSettings): Promise<void> {
  await redis.set(teamSettingsKey(), JSON.stringify(s));
}

/** Stored value wins; env var is the default. */
export async function resolveInviteWebhookUrl(): Promise<string | undefined> {
  const s = await getTeamSettings();
  return s.inviteWebhookUrl || env.TEAM_INVITE_WEBHOOK_URL;
}
