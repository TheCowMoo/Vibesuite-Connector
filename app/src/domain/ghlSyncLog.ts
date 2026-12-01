import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import type { RsvpStatus } from './campaignStats';

/**
 * What happened each time a reply was passed to GoHighLevel for one person on one event, so the
 * contact timeline can answer "did GoHighLevel get it?" without anyone reading logs.
 */
export interface GhlSyncEntry {
  at: number;
  rsvp: RsvpStatus;
  ok: boolean;
  /** API mode only: whether a GoHighLevel contact matched the email. */
  contactFound?: boolean;
  /** Whether a reply webhook was sent. */
  webhook?: boolean;
  /** Short failure reason when `ok` is false. */
  error?: string;
}

export const GHL_SYNC_LOG_LIMIT = 10;

export function appendGhlSync(existing: GhlSyncEntry[] | undefined, entry: GhlSyncEntry, limit = GHL_SYNC_LOG_LIMIT): GhlSyncEntry[] {
  const out = Array.isArray(existing) ? existing.slice() : [];
  out.push({ ...entry, ...(entry.error ? { error: entry.error.slice(0, 200) } : {}) });
  return out.slice(-Math.max(1, limit));
}

export function parseGhlSyncLog(raw: string | undefined | null): GhlSyncEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e): e is GhlSyncEntry =>
      Boolean(e) && typeof e === 'object' && typeof (e as GhlSyncEntry).at === 'number' && typeof (e as GhlSyncEntry).ok === 'boolean',
    );
  } catch {
    return [];
  }
}

/** Best-effort: callers swallow errors, because this log must never block the sync itself. */
export async function recordGhlSync(connectionId: string, eventId: string, email: string, entry: GhlSyncEntry): Promise<void> {
  const key = REDIS_KEYS.ghlSyncLog(connectionId, eventId);
  const field = email.trim().toLowerCase();
  const next = appendGhlSync(parseGhlSyncLog(await redis.hget(key, field)), entry);
  await redis.hset(key, field, JSON.stringify(next));
}

/** eventId -> email -> entries, for many events of one connection in one round trip. */
export async function getGhlSyncLog(
  connectionId: string,
  eventIds: string[],
): Promise<Map<string, Map<string, GhlSyncEntry[]>>> {
  const unique = Array.from(new Set(eventIds.filter(Boolean)));
  const out = new Map<string, Map<string, GhlSyncEntry[]>>();
  if (!unique.length) return out;
  const pipe = redis.pipeline();
  unique.forEach((eventId) => pipe.hgetall(REDIS_KEYS.ghlSyncLog(connectionId, eventId)));
  const results = (await pipe.exec()) as unknown as Array<[Error | null, unknown]> | null;
  unique.forEach((eventId, i) => {
    const raw = results?.[i]?.[1];
    const map = new Map<string, GhlSyncEntry[]>();
    if (raw && typeof raw === 'object') {
      for (const [email, json] of Object.entries(raw as Record<string, string>)) {
        map.set(email.trim().toLowerCase(), parseGhlSyncLog(json));
      }
    }
    out.set(eventId, map);
  });
  return out;
}
