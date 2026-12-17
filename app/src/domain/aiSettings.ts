import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { seal, open } from '../lib/crypto';
import { currentWorkspaceId } from './workspaceContext';
import { replaceRetiredModel } from './aiModels';

export type AiProvider = 'openai' | 'claude' | 'gemini' | 'deepseek' | 'custom';

export interface AiSettings {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export const AI_DEFAULTS: Record<AiProvider, { model: string; baseUrl: string }> = {
  openai: { model: 'gpt-6-luna', baseUrl: 'https://api.openai.com/v1' },
  claude: { model: 'claude-sonnet-5-5', baseUrl: 'https://api.anthropic.com/v1' },
  gemini: { model: 'gemini-3.8-flash', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
  deepseek: { model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1' },
  custom: { model: '', baseUrl: '' },
};

export function maskKey(key: string): string {
  if (!key || key.length < 8) return key ? '••••' : '';
  return key.slice(0, 4) + '••••' + key.slice(-4);
}

function aiSettingsKey(): string {
  const workspaceId = currentWorkspaceId();
  return workspaceId ? REDIS_KEYS.workspaceAiSettings(workspaceId) : REDIS_KEYS.aiSettings();
}

export async function getAiSettings(): Promise<AiSettings | null> {
  const workspaceId = currentWorkspaceId();
  let raw = await redis.get(aiSettingsKey());
  if (!raw && workspaceId === 'default') raw = await redis.get(REDIS_KEYS.aiSettings());
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AiSettings;
    parsed.apiKey = open(parsed.apiKey, env.CREDENTIALS_ENCRYPTION_KEY);
    // A custom gateway names its own models; only translate names sent to the provider itself.
    const usesProviderEndpoint =
      parsed.provider !== 'custom' &&
      (!parsed.baseUrl || parsed.baseUrl.replace(/\/+$/, '') === AI_DEFAULTS[parsed.provider]?.baseUrl);
    if (usesProviderEndpoint && parsed.model) parsed.model = replaceRetiredModel(parsed.model);
    return parsed;
  } catch {
    return null;
  }
}

export async function saveAiSettings(s: AiSettings): Promise<void> {
  await redis.set(aiSettingsKey(), JSON.stringify({ ...s, apiKey: seal(s.apiKey, env.CREDENTIALS_ENCRYPTION_KEY) }));
}

export async function deleteAiSettings(): Promise<void> {
  await redis.del(aiSettingsKey());
}
