import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { seal, open } from '../lib/crypto';
import { defaultZoomAuthMode } from '../video/zoomAuth';
import type { ZoomAuthMode } from './zoomStore';
import { currentWorkspaceId } from './workspaceContext';

export interface VideoSettings {
  /**
   * How Zoom is authorised. `s2s` (default) is the original account-wide Server-to-Server app;
   * `user` uses a user-managed General App where each connection holds its own authorised hosts.
   * Absent means `s2s`, so existing installs behave exactly as before.
   */
  zoomAuthMode?: ZoomAuthMode;
  zoom?: { accountId: string; clientId: string; clientSecret: string };
  webinargeek?: { apiKey: string };
}

export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length < 8) return '••••';
  return secret.slice(0, 4) + '••••' + secret.slice(-4);
}

function videoSettingsKey(): string {
  const workspaceId = currentWorkspaceId();
  return workspaceId ? REDIS_KEYS.workspaceVideoSettings(workspaceId) : REDIS_KEYS.videoSettings();
}

export async function getVideoSettings(): Promise<VideoSettings> {
  const workspaceId = currentWorkspaceId();
  let raw = await redis.get(videoSettingsKey());
  if (!raw && workspaceId === 'default') raw = await redis.get(REDIS_KEYS.videoSettings());
  if (!raw) return {};
  try {
    return JSON.parse(open(raw, env.CREDENTIALS_ENCRYPTION_KEY)) as VideoSettings;
  } catch {
    return {};
  }
}

export async function saveVideoSettings(s: VideoSettings): Promise<void> {
  await redis.set(videoSettingsKey(), seal(JSON.stringify(s), env.CREDENTIALS_ENCRYPTION_KEY));
}

export function publicVideoSettings(s: VideoSettings): Record<string, unknown> {
  return {
    zoomAuthMode: defaultZoomAuthMode(s.zoomAuthMode),
    zoom: s.zoom
      ? { accountId: s.zoom.accountId, clientId: s.zoom.clientId, clientSecretMasked: maskSecret(s.zoom.clientSecret) }
      : undefined,
    webinargeek: s.webinargeek ? { apiKeyMasked: maskSecret(s.webinargeek.apiKey) } : undefined,
  };
}
