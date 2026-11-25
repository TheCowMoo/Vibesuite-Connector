import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import type { AdvisorAnalysis, ApplyLogEntry } from './advisorTypes';
import { currentWorkspaceId } from './workspaceContext';

function analysisKey(): string {
  const workspaceId = currentWorkspaceId();
  return workspaceId ? REDIS_KEYS.workspaceAdvisorAnalysis(workspaceId) : REDIS_KEYS.advisorAnalysis();
}

function applyLogKey(): string {
  const workspaceId = currentWorkspaceId();
  return workspaceId ? REDIS_KEYS.workspaceAdvisorApplyLog(workspaceId) : REDIS_KEYS.advisorApplyLog();
}

export async function saveAnalysis(analysis: AdvisorAnalysis): Promise<void> {
  await redis.set(analysisKey(), JSON.stringify(analysis));
}

export async function getAnalysis(): Promise<AdvisorAnalysis | null> {
  const workspaceId = currentWorkspaceId();
  let raw = await redis.get(analysisKey());
  if (!raw && workspaceId === 'default') raw = await redis.get(REDIS_KEYS.advisorAnalysis());
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AdvisorAnalysis;
  } catch {
    return null;
  }
}

/** Append-only audit trail of every Apply, capped at 200 entries. */
export async function appendApplyLog(entry: ApplyLogEntry): Promise<void> {
  const key = applyLogKey();
  await redis.multi().lpush(key, JSON.stringify(entry)).ltrim(key, 0, 199).exec();
}

export async function getApplyLog(limit = 50): Promise<ApplyLogEntry[]> {
  const workspaceId = currentWorkspaceId();
  let key = applyLogKey();
  let raw = await redis.lrange(key, 0, Math.max(0, limit - 1));
  if (!raw.length && workspaceId === 'default') {
    key = REDIS_KEYS.advisorApplyLog();
    raw = await redis.lrange(key, 0, Math.max(0, limit - 1));
  }
  return raw
    .map((r) => {
      try {
        return JSON.parse(r) as ApplyLogEntry;
      } catch {
        return null;
      }
    })
    .filter((e): e is ApplyLogEntry => e !== null);
}
