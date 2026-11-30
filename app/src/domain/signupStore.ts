import { randomUUID } from 'node:crypto';
import { redis } from '../queue/connection';
import { REDIS_KEYS } from '../config/constants';
import { env } from '../config/env';
import { open, seal } from '../lib/crypto';
import { randomToken, sha256 } from '../lib/tokens';
import { signupExpiryMs, type SignupMetadata, type SignupRecord, type SignupRole } from './signup';

/** Accepted/revoked records stay long enough to answer "what happened to this link?" */
export const SIGNUP_RECORD_RETENTION_SECONDS = 30 * 24 * 60 * 60;
/** A claim older than this is treated as a crashed request and may be retried. */
const PROCESSING_STALE_MS = 2 * 60 * 1000;
const WORKSPACE_LOCK_SECONDS = 15;

/**
 * Replace the previous pending link for this email in the same step as writing the new one, so the
 * old URL stops working the moment a newer one is issued. Only the newest pending link survives.
 */
const CREATE_SIGNUP_LUA = `
local oldId = redis.call('GET', KEYS[1])
if oldId then
  local oldKey = ARGV[1] .. oldId
  local oldRaw = redis.call('GET', oldKey)
  if oldRaw then
    local ok, old = pcall(cjson.decode, oldRaw)
    if ok and old then
      if old.status == 'pending' then
        if tonumber(old.expiresAt) < tonumber(ARGV[3]) then
          old.status = 'expired'
          old.expiredAt = tonumber(ARGV[3])
        else
          old.status = 'revoked'
          old.revokedAt = tonumber(ARGV[3])
          old.revokedReason = 'reissued'
        end
        redis.call('SET', oldKey, cjson.encode(old), 'EX', tonumber(ARGV[8]))
      end
      if old.tokenHash then
        -- Keep the hash so the old link can say "already used"/"revoked" instead of "invalid".
        redis.call('SET', ARGV[2] .. old.tokenHash, oldId, 'EX', tonumber(ARGV[8]))
      end
    end
  end
  redis.call('DEL', KEYS[1])
end
redis.call('SET', KEYS[2], ARGV[4], 'EX', tonumber(ARGV[7]))
redis.call('SET', KEYS[3], ARGV[5], 'EX', tonumber(ARGV[7]))
redis.call('SET', KEYS[1], ARGV[5], 'EX', tonumber(ARGV[6]))
redis.call('SADD', KEYS[4], ARGV[5])
redis.call('SADD', KEYS[5], ARGV[5])
return 1
`;

/**
 * Atomically move a pending signup to `processing`. Exactly one concurrent submit can win. The
 * script also rejects an already-accepted/revoked/expired link and checks the email index before
 * consuming the token, so a link for an existing account is not burned silently.
 */
const CLAIM_SIGNUP_LUA = `
local id = redis.call('GET', KEYS[1])
if not id then return cjson.encode({ error = 'invalid' }) end
local recordKey = ARGV[1] .. id
local raw = redis.call('GET', recordKey)
if not raw then return cjson.encode({ error = 'invalid' }) end
local ok, rec = pcall(cjson.decode, raw)
if not ok or not rec then return cjson.encode({ error = 'invalid' }) end

local now = tonumber(ARGV[2])
if rec.status == 'accepted' or rec.status == 'revoked' then
  return cjson.encode({ error = 'used' })
end
if rec.status == 'expired' then
  return cjson.encode({ error = 'expired' })
end
if tonumber(rec.expiresAt) < now then
  rec.status = 'expired'
  rec.expiredAt = now
  redis.call('SET', recordKey, cjson.encode(rec), 'EX', tonumber(ARGV[5]))
  redis.call('SET', KEYS[1], id, 'EX', tonumber(ARGV[5]))
  if rec.emailLower then
    local pointer = redis.call('GET', ARGV[7] .. rec.emailLower)
    if pointer == id then redis.call('DEL', ARGV[7] .. rec.emailLower) end
  end
  return cjson.encode({ error = 'expired' })
end
if rec.status == 'processing' then
  local age = now - tonumber(rec.processingAt or 0)
  if age < tonumber(ARGV[3]) then
    return cjson.encode({ error = 'processing' })
  end
end

if rec.emailLower and redis.call('EXISTS', ARGV[6] .. rec.emailLower) == 1 then
  rec.status = 'revoked'
  rec.revokedAt = now
  rec.revokedReason = 'email_exists'
  redis.call('SET', recordKey, cjson.encode(rec), 'EX', tonumber(ARGV[5]))
  redis.call('SET', KEYS[1], id, 'EX', tonumber(ARGV[5]))
  local pointer = redis.call('GET', ARGV[7] .. rec.emailLower)
  if pointer == id then redis.call('DEL', ARGV[7] .. rec.emailLower) end
  return cjson.encode({ error = 'email_exists' })
end

rec.status = 'processing'
rec.processingAt = now
rec.processingBy = ARGV[4]
redis.call('SET', recordKey, cjson.encode(rec), 'EX', tonumber(ARGV[5]))
return cjson.encode({ ok = true, record = rec, claimId = ARGV[4] })
`;

/** Finalize only the claim that still owns the record. */
const COMPLETE_SIGNUP_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local ok, rec = pcall(cjson.decode, raw)
if not ok or not rec then return 0 end
if rec.processingBy ~= ARGV[1] then return 0 end
rec.status = 'accepted'
rec.acceptedAt = tonumber(ARGV[2])
rec.acceptedUserId = ARGV[3]
rec.processingBy = nil
rec.processingAt = nil
redis.call('SET', KEYS[1], cjson.encode(rec), 'EX', tonumber(ARGV[4]))
redis.call('SET', KEYS[2], rec.id, 'EX', tonumber(ARGV[4]))
local pointer = redis.call('GET', KEYS[3])
if pointer == rec.id then redis.call('DEL', KEYS[3]) end
return 1
`;

/** Return a failed attempt to `pending` so the person can correct their password and retry. */
const RELEASE_SIGNUP_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local ok, rec = pcall(cjson.decode, raw)
if not ok or not rec then return 0 end
if rec.processingBy ~= ARGV[1] then return 0 end
rec.status = 'pending'
rec.processingBy = nil
rec.processingAt = nil
redis.call('SET', KEYS[1], cjson.encode(rec), 'EX', tonumber(ARGV[2]))
return 1
`;

const SAVE_DELIVERY_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local ok, rec = pcall(cjson.decode, raw)
if not ok or not rec then return 0 end
rec.deliveryAt = tonumber(ARGV[1])
rec.deliveryOk = (ARGV[2] == '1')
rec.deliveryVia = ARGV[3]
if ARGV[4] == '' then
  rec.deliveryDetail = nil
else
  rec.deliveryDetail = ARGV[4]
end
redis.call('SET', KEYS[1], cjson.encode(rec), 'EX', tonumber(ARGV[5]))
return 1
`;

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

function parseSignup(raw: string | null | undefined): SignupRecord | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SignupRecord;
  } catch {
    return null;
  }
}

export interface CreateSignupInput {
  workspaceId: string;
  email: string;
  name?: string;
  role: SignupRole;
  createdBy: string;
  expiresInHours: number;
  sourceIp?: string;
  metadata?: SignupMetadata;
}

export interface CreatedSignup {
  record: SignupRecord;
  /** Returned once for the email URL; never persisted. */
  token: string;
}

export async function createSignup(input: CreateSignupInput): Promise<CreatedSignup> {
  const now = Date.now();
  const emailLower = input.email.trim().toLowerCase();
  const token = randomToken(32);
  const tokenHash = sha256(token);
  const id = randomUUID();
  const expiresAt = signupExpiryMs(input.expiresInHours, now);

  const record: SignupRecord = {
    id,
    workspaceId: input.workspaceId,
    email: input.email.trim(),
    emailLower,
    role: input.role,
    tokenHash,
    tokenSealed: seal(token, env.CREDENTIALS_ENCRYPTION_KEY),
    createdBy: input.createdBy,
    createdAt: now,
    expiresAt,
    status: 'pending',
    ...(input.name ? { name: input.name } : {}),
    ...(input.sourceIp ? { sourceIp: input.sourceIp } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
  };

  const pendingTtl = Math.max(1, Math.ceil((expiresAt - now) / 1000));
  const recordTtl = pendingTtl + SIGNUP_RECORD_RETENTION_SECONDS;

  await redis.eval(
    CREATE_SIGNUP_LUA,
    5,
    REDIS_KEYS.authSignupByEmail(emailLower),
    REDIS_KEYS.authSignup(id),
    REDIS_KEYS.authSignupToken(tokenHash),
    REDIS_KEYS.authSignups(),
    REDIS_KEYS.workspaceSignups(input.workspaceId),
    REDIS_KEYS.authSignup(''),
    REDIS_KEYS.authSignupToken(''),
    String(now),
    JSON.stringify(record),
    id,
    String(pendingTtl),
    String(recordTtl),
    String(SIGNUP_RECORD_RETENTION_SECONDS),
  );

  return { record, token };
}

export async function getSignup(id: string): Promise<SignupRecord | null> {
  return parseSignup(await redis.get(REDIS_KEYS.authSignup(id)));
}

/**
 * Decrypt the token for an idempotent webhook retry. The sealed value never leaves the server
 * except through the secret-authenticated signup webhook response.
 */
export function revealSignupToken(
  record: Pick<SignupRecord, 'tokenSealed'>,
  key: string | undefined = env.CREDENTIALS_ENCRYPTION_KEY,
): string | null {
  if (!record.tokenSealed) return null;
  try {
    return open(record.tokenSealed, key);
  } catch {
    return null;
  }
}

export async function getSignupByTokenHash(tokenHash: string): Promise<SignupRecord | null> {
  const id = await redis.get(REDIS_KEYS.authSignupToken(tokenHash));
  if (!id) return null;
  return getSignup(id);
}

export async function listSignupsForWorkspace(workspaceId: string): Promise<SignupRecord[]> {
  const ids = await redis.smembers(REDIS_KEYS.workspaceSignups(workspaceId));
  const records = await Promise.all(ids.map((id) => getSignup(id)));
  return records
    .filter((record): record is SignupRecord => record !== null && record.workspaceId === workspaceId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Keep delivery facts on the record so an idempotent retry can report what happened.
 *
 * Read-modify-write inside Lua, because a newer issuance may have revoked this record while the
 * email was sending. Saving the whole in-memory record would resurrect a stale `pending` status.
 */
export async function saveSignupDelivery(
  id: string,
  delivery: { ok: boolean; via: string; detail?: string },
): Promise<void> {
  await redis.eval(
    SAVE_DELIVERY_LUA,
    1,
    REDIS_KEYS.authSignup(id),
    String(Date.now()),
    delivery.ok ? '1' : '0',
    delivery.via,
    delivery.detail ? delivery.detail.slice(0, 300) : '',
    String(SIGNUP_RECORD_RETENTION_SECONDS + 86400),
  );
}

export type SignupClaimFailure = 'invalid' | 'used' | 'expired' | 'processing' | 'email_exists';

export interface SignupClaimResult {
  record?: SignupRecord;
  claimId?: string;
  error?: SignupClaimFailure;
}

export async function claimSignup(tokenHash: string, now = Date.now()): Promise<SignupClaimResult> {
  const claimId = randomUUID();
  const raw = await redis.eval(
    CLAIM_SIGNUP_LUA,
    1,
    REDIS_KEYS.authSignupToken(tokenHash),
    REDIS_KEYS.authSignup(''),
    String(now),
    String(PROCESSING_STALE_MS),
    claimId,
    String(SIGNUP_RECORD_RETENTION_SECONDS + 86400),
    REDIS_KEYS.authEmail(''),
    REDIS_KEYS.authSignupByEmail(''),
  );

  let parsed: { ok?: boolean; error?: SignupClaimFailure; record?: SignupRecord; claimId?: string };
  try {
    parsed = JSON.parse(String(raw)) as typeof parsed;
  } catch {
    return { error: 'invalid' };
  }
  if (parsed.error) return { error: parsed.error };
  if (!parsed.record || !parsed.claimId) return { error: 'invalid' };
  return { record: parsed.record, claimId: parsed.claimId };
}

/** Returns false when the claim was taken over, which means the account must not be counted twice. */
export async function completeSignup(
  record: SignupRecord,
  claimId: string,
  userId: string,
): Promise<boolean> {
  const out = await redis.eval(
    COMPLETE_SIGNUP_LUA,
    3,
    REDIS_KEYS.authSignup(record.id),
    REDIS_KEYS.authSignupToken(record.tokenHash),
    REDIS_KEYS.authSignupByEmail(record.emailLower),
    claimId,
    String(Date.now()),
    userId,
    String(SIGNUP_RECORD_RETENTION_SECONDS + 86400),
  );
  return Number(out) === 1;
}

export async function releaseSignup(record: SignupRecord, claimId: string): Promise<boolean> {
  const out = await redis.eval(
    RELEASE_SIGNUP_LUA,
    1,
    REDIS_KEYS.authSignup(record.id),
    claimId,
    String(SIGNUP_RECORD_RETENTION_SECONDS + 86400),
  );
  return Number(out) === 1;
}

/**
 * Serialise final acceptance per workspace so two different links cannot both take the last
 * member slot. The lock expires on its own if the process dies.
 */
export async function acquireWorkspaceSignupLock(workspaceId: string): Promise<string | null> {
  const token = randomUUID();
  const ok = await redis.set(
    REDIS_KEYS.workspaceSignupLock(workspaceId),
    token,
    'EX',
    WORKSPACE_LOCK_SECONDS,
    'NX',
  );
  return ok === 'OK' ? token : null;
}

export async function releaseWorkspaceSignupLock(
  workspaceId: string,
  token: string,
): Promise<void> {
  await redis.eval(RELEASE_LOCK_LUA, 1, REDIS_KEYS.workspaceSignupLock(workspaceId), token);
}

export async function getSignupIdempotency(key: string): Promise<string | null> {
  return redis.get(REDIS_KEYS.authSignupIdempotency(key));
}

export async function saveSignupIdempotency(key: string, signupId: string): Promise<void> {
  await redis.set(REDIS_KEYS.authSignupIdempotency(key), signupId, 'EX', 24 * 60 * 60);
}

export async function deleteSignupIdempotency(key: string): Promise<void> {
  await redis.del(REDIS_KEYS.authSignupIdempotency(key));
}

export async function getSignupAttempts(key: string): Promise<number> {
  const value = await redis.get(REDIS_KEYS.authSignupAttempts(key));
  return value ? Number(value) : 0;
}

export async function bumpSignupAttempts(key: string, ttlSeconds: number): Promise<number> {
  const n = await redis.incr(REDIS_KEYS.authSignupAttempts(key));
  if (n === 1) await redis.expire(REDIS_KEYS.authSignupAttempts(key), ttlSeconds);
  return n;
}

/**
 * Remove every signup record owned by a workspace. Used by the hard-purge path, because leaving a
 * live token behind would let somebody sign into a workspace that no longer exists.
 */
export async function deleteSignupsForWorkspace(workspaceId: string): Promise<number> {
  const indexKey = REDIS_KEYS.workspaceSignups(workspaceId);
  const ids = await redis.smembers(indexKey);
  let deleted = 0;

  for (const id of ids) {
    const record = await getSignup(id);
    if (!record || record.workspaceId !== workspaceId) {
      await redis.srem(REDIS_KEYS.authSignups(), id);
      continue;
    }
    await redis.del(REDIS_KEYS.authSignup(id));
    await redis.del(REDIS_KEYS.authSignupToken(record.tokenHash));
    const pointer = await redis.get(REDIS_KEYS.authSignupByEmail(record.emailLower));
    if (pointer === id) await redis.del(REDIS_KEYS.authSignupByEmail(record.emailLower));
    await redis.srem(REDIS_KEYS.authSignups(), id);
    deleted += 1;
  }

  await redis.del(indexKey);
  return deleted;
}

