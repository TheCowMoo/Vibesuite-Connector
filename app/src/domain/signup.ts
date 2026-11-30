export const SIGNUP_ROLES = ['viewer', 'member'] as const;
export type SignupRole = (typeof SIGNUP_ROLES)[number];

export type SignupStatus = 'pending' | 'processing' | 'accepted' | 'revoked' | 'expired';

export type SignupMetadataValue = string | number | boolean;
export type SignupMetadata = Record<string, SignupMetadataValue>;

/**
 * A one-time account signup issued by the inbound signup webhook.
 *
 * The raw bearer token is never stored: `tokenHash` is the SHA-256 used to look the record up.
 * The record survives acceptance/revocation for audit, but its token index and email pointer do not.
 */
export interface SignupRecord {
  id: string;
  workspaceId: string;
  email: string;
  emailLower: string;
  name?: string;
  role: SignupRole;
  tokenHash: string;
  /** Sealed with CREDENTIALS_ENCRYPTION_KEY so an idempotent webhook retry can return the same link. */
  tokenSealed?: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  status: SignupStatus;
  sourceIp?: string;
  metadata?: SignupMetadata;
  deliveryAt?: number;
  deliveryOk?: boolean;
  deliveryVia?: string;
  deliveryDetail?: string;
  processingAt?: number;
  processingBy?: string;
  acceptedAt?: number;
  acceptedUserId?: string;
  revokedAt?: number;
  revokedReason?: string;
  expiredAt?: number;
}

export interface SignupRequest {
  email: string;
  name?: string;
  workspaceId?: string;
  workspaceSlug?: string;
  role: SignupRole;
  expiresInHours: number;
  metadata?: SignupMetadata;
  sendEmail: boolean;
  eventId?: string;
}

export interface SignupRequestDefaults {
  role: SignupRole;
  expiresInHours: number;
}

export type SignupRequestResult =
  | { ok: true; value: SignupRequest }
  | { ok: false; error: string };

export class SignupError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'SignupError';
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/g;

function text(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(CONTROL_RE, ' ')
    .trim()
    .slice(0, max);
}

function normalizeMetadata(
  value: unknown,
): { ok: true; value?: SignupMetadata } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'metadata must be a JSON object' };
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 20) return { ok: false, error: 'metadata can have at most 20 keys' };

  const out: SignupMetadata = {};
  for (const [rawKey, rawValue] of entries) {
    const key = text(rawKey, 64);
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (typeof rawValue === 'string') {
      out[key] = rawValue.replace(CONTROL_RE, ' ').trim().slice(0, 500);
    } else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      out[key] = rawValue;
    } else if (typeof rawValue === 'boolean') {
      out[key] = rawValue;
    } else {
      return { ok: false, error: `metadata.${key} must be a string, number or boolean` };
    }
  }
  if (JSON.stringify(out).length > 2000) return { ok: false, error: 'metadata is too large' };
  return { ok: true, value: Object.keys(out).length ? out : undefined };
}

/**
 * Validate and normalise the inbound webhook body. Unknown fields are ignored so a GHL workflow can
 * post its whole contact object without breaking the contract.
 */
export function normalizeSignupRequest(
  input: unknown,
  defaults: SignupRequestDefaults,
): SignupRequestResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'send a JSON object' };
  }
  const raw = input as Record<string, unknown>;

  const email = text(raw.email, 320).toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return { ok: false, error: 'a valid email is required' };

  const name = text(raw.name, 120) || undefined;
  const workspaceId = text(raw.workspaceId, 200) || undefined;
  const workspaceSlug = text(raw.workspaceSlug, 80) || undefined;
  if (!workspaceId && !workspaceSlug) {
    return { ok: false, error: 'workspaceId or workspaceSlug is required' };
  }

  const roleRaw = raw.role === undefined ? defaults.role : text(raw.role, 20).toLowerCase();
  if (!(SIGNUP_ROLES as readonly string[]).includes(roleRaw)) {
    return { ok: false, error: 'role must be viewer or member' };
  }

  const expiresInHours =
    raw.expiresInHours === undefined ? defaults.expiresInHours : Number(raw.expiresInHours);
  if (!Number.isFinite(expiresInHours) || expiresInHours < 1 || expiresInHours > 720) {
    return { ok: false, error: 'expiresInHours must be between 1 and 720' };
  }

  const metadata = normalizeMetadata(raw.metadata);
  if (!metadata.ok) return metadata;

  if (raw.sendEmail !== undefined && typeof raw.sendEmail !== 'boolean') {
    return { ok: false, error: 'sendEmail must be true or false' };
  }
  // Link-return is the default. Set sendEmail:true to also deliver it through System email.
  const sendEmail = raw.sendEmail === undefined ? false : (raw.sendEmail as boolean);

  const eventId = text(raw.eventId, 200) || text(raw.idempotencyKey, 200) || undefined;

  return {
    ok: true,
    value: {
      email,
      name,
      workspaceId,
      workspaceSlug,
      role: roleRaw as SignupRole,
      expiresInHours: Math.round(expiresInHours),
      metadata: metadata.value,
      sendEmail,
      eventId,
    },
  };
}

export function signupUrlFor(token: string, baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}/signup?token=${encodeURIComponent(token)}`;
}

export function signupExpiryMs(hours: number, now = Date.now()): number {
  return now + Math.round(hours) * 60 * 60 * 1000;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** UTC so the wording in the email is stable regardless of the server timezone. */
export function formatSignupExpiry(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'soon';
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

export interface PublicSignup {
  id: string;
  email: string;
  name: string | null;
  workspaceId: string;
  role: SignupRole;
  status: SignupStatus;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
}

/** Safe external representation: never includes the token hash or delivery internals. */
export function publicSignup(record: SignupRecord, now = Date.now()): PublicSignup {
  const status =
    record.status === 'pending' && record.expiresAt < now ? ('expired' as const) : record.status;
  return {
    id: record.id,
    email: record.email,
    name: record.name ?? null,
    workspaceId: record.workspaceId,
    role: record.role,
    status,
    createdAt: new Date(record.createdAt).toISOString(),
    expiresAt: new Date(record.expiresAt).toISOString(),
    acceptedAt: record.acceptedAt ? new Date(record.acceptedAt).toISOString() : null,
    revokedAt: record.revokedAt ? new Date(record.revokedAt).toISOString() : null,
  };
}
