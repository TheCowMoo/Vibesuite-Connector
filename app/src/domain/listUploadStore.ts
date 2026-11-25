import { randomUUID } from 'node:crypto';
import { env } from '../config/env';
import { REDIS_KEYS } from '../config/constants';
import { redis } from '../queue/connection';
import { recordVisible, workspaceForWrite } from './workspaceContext';

export interface ListUploadRecord {
  id: string;
  workspaceId?: string;
  name: string;
  criteria: string;
  fileName?: string;
  totalBytes: number;
  totalChunks: number;
  createdAt: number;
  expiresAt: number;
}

export interface ListUploadLimits {
  maxUploadMb: number;
  maxUploadBytes: number;
  maxRows: number;
  chunkMb: number;
  chunkBytes: number;
  ttlSeconds: number;
}

/** One source of truth for the API, the browser hint and the temporary Redis keys. */
export function listUploadLimits(): ListUploadLimits {
  const maxUploadBytes = env.LIST_MAX_UPLOAD_MB * 1024 * 1024;
  const chunkBytes = env.LIST_UPLOAD_CHUNK_MB * 1024 * 1024;
  return {
    maxUploadMb: env.LIST_MAX_UPLOAD_MB,
    maxUploadBytes,
    maxRows: env.LIST_MAX_ROWS,
    chunkMb: env.LIST_UPLOAD_CHUNK_MB,
    chunkBytes,
    ttlSeconds: env.LIST_UPLOAD_TTL_MINUTES * 60,
  };
}

/** A chunk count derived from bytes, not characters, so UTF-8 boundaries stay stable. */
export function expectedUploadChunks(totalBytes: number, chunkBytes: number): number {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0 || !Number.isFinite(chunkBytes) || chunkBytes <= 0) {
    return 0;
  }
  return Math.ceil(totalBytes / chunkBytes);
}

export async function createListUpload(input: {
  name: string;
  criteria: string;
  fileName?: string;
  totalBytes: number;
  totalChunks: number;
}): Promise<ListUploadRecord> {
  const now = Date.now();
  const ttlSeconds = listUploadLimits().ttlSeconds;
  const rec: ListUploadRecord = {
    id: randomUUID(),
    workspaceId: workspaceForWrite(),
    name: input.name,
    criteria: input.criteria,
    ...(input.fileName ? { fileName: input.fileName } : {}),
    totalBytes: input.totalBytes,
    totalChunks: input.totalChunks,
    createdAt: now,
    expiresAt: now + ttlSeconds * 1000,
  };
  await redis.set(REDIS_KEYS.listUpload(rec.id), JSON.stringify(rec), 'EX', ttlSeconds);
  return rec;
}

export async function getListUpload(id: string): Promise<ListUploadRecord | null> {
  const raw = await redis.get(REDIS_KEYS.listUpload(id));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as ListUploadRecord;
    if (
      !rec ||
      !recordVisible(rec.workspaceId) ||
      rec.id !== id ||
      !Number.isInteger(rec.totalChunks) ||
      rec.totalChunks < 1 ||
      !Number.isInteger(rec.totalBytes) ||
      rec.totalBytes < 1
    ) {
      return null;
    }
    return rec;
  } catch {
    return null;
  }
}

export async function saveListUploadChunk(id: string, index: number, data: string): Promise<void> {
  const ttlSeconds = listUploadLimits().ttlSeconds;
  await redis
    .multi()
    .hset(REDIS_KEYS.listUploadChunks(id), String(index), data)
    .expire(REDIS_KEYS.listUploadChunks(id), ttlSeconds)
    .expire(REDIS_KEYS.listUpload(id), ttlSeconds)
    .exec();
}

/** Returns one slot per declared index, preserving nulls so the caller can name the gap. */
export async function getListUploadChunks(rec: ListUploadRecord): Promise<Array<string | null>> {
  const fields = Array.from({ length: rec.totalChunks }, (_, index) => String(index));
  return redis.hmget(REDIS_KEYS.listUploadChunks(rec.id), ...fields);
}

export async function deleteListUpload(id: string): Promise<void> {
  await redis.del(REDIS_KEYS.listUpload(id), REDIS_KEYS.listUploadChunks(id));
}
