import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import { sha256 } from '../../lib/tokens';
import {
  SignupError,
  normalizeSignupRequest,
  publicSignup,
  signupUrlFor,
  type SignupRecord,
  type SignupRequest,
} from '../../domain/signup';
import { createSignupInvite } from '../../domain/signupService';
import {
  bumpSignupAttempts,
  deleteSignupIdempotency,
  getSignup,
  getSignupAttempts,
  getSignupIdempotency,
  revealSignupToken,
  saveSignupIdempotency,
} from '../../domain/signupStore';
import { getWorkspace, listAllWorkspaces } from '../../domain/workspaceStore';
import type { WorkspaceRecord } from '../../domain/workspace';

const WEBHOOK_BODY_LIMIT = 16 * 1024;
const EMAIL_WINDOW_SECONDS = 15 * 60;
const MAX_PER_EMAIL_PER_WINDOW = 3;
const MAX_PER_WORKSPACE_PER_HOUR = 500;

function headerValue(req: FastifyRequest, name: string): string {
  const raw = req.headers[name];
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function providedSecret(req: FastifyRequest): string {
  const direct = headerValue(req, 'x-vibesuite-secret').trim();
  if (direct) return direct;
  const bearer = /^Bearer\s+(.+)$/i.exec(headerValue(req, 'authorization').trim());
  if (bearer) return bearer[1].trim();
  // Compatibility fallback for workflow tools that cannot set custom headers. Prefer the header:
  // query strings are more likely to end up in access logs.
  const query = req.query as { key?: unknown; secret?: unknown } | undefined;
  if (typeof query?.key === 'string') return query.key.trim();
  if (typeof query?.secret === 'string') return query.secret.trim();
  return '';
}

/** Constant-time comparison; a length mismatch is safe to report as a mismatch. */
function secretMatches(provided: string): boolean {
  const expected = env.SIGNUP_WEBHOOK_SECRET || '';
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function resolveWorkspace(value: SignupRequest): Promise<WorkspaceRecord> {
  if (value.workspaceId) {
    const byId = await getWorkspace(value.workspaceId);
    if (byId) return byId;
  }
  if (value.workspaceSlug) {
    const wanted = value.workspaceSlug.toLowerCase();
    const matches = (await listAllWorkspaces()).filter(
      (workspace) => workspace.slug.toLowerCase() === wanted,
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      throw new SignupError(
        409,
        'workspaceSlug matches more than one workspace — use workspaceId',
        'ambiguous_workspace',
      );
    }
  }
  throw new SignupError(404, 'workspace not found', 'workspace_not_found');
}

function deliverySummary(record: SignupRecord): { ok: boolean; via: string; detail?: string } {
  return {
    ok: record.deliveryOk === true,
    via: record.deliveryVia || 'none',
    ...(record.deliveryDetail ? { detail: record.deliveryDetail } : {}),
  };
}

export async function signupRoutes(app: FastifyInstance): Promise<void> {
  /**
   * Inbound signup webhook. Public by path, authenticated by a shared secret. One recipient per
   * call; the caller can loop its workflow. `eventId` (or an Idempotency-Key header) makes retries
   * safe and prevents duplicate emails.
   */
  app.post('/webhooks/signup', { bodyLimit: WEBHOOK_BODY_LIMIT }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');

    if (!env.SIGNUP_WEBHOOK_SECRET) {
      reply.code(503).send({ error: 'the signup webhook is not configured' });
      return;
    }
    if (!secretMatches(providedSecret(req))) {
      reply.code(401).send({ error: 'invalid webhook secret' });
      return;
    }

    const normalized = normalizeSignupRequest(req.body, {
      role: env.SIGNUP_DEFAULT_ROLE,
      expiresInHours: env.SIGNUP_TTL_HOURS,
    });
    if (!normalized.ok) {
      reply.code(400).send({ error: normalized.error });
      return;
    }
    const value = normalized.value;

    let workspace: WorkspaceRecord;
    try {
      workspace = await resolveWorkspace(value);
    } catch (err) {
      const known = err instanceof SignupError;
      reply.code(known ? err.status : 404).send({
        error: known ? err.message : 'workspace not found',
        ...(known ? { code: err.code } : {}),
      });
      return;
    }

    const idempotency = value.eventId || headerValue(req, 'idempotency-key').trim();
    // Namespace by workspace so two clients using the same workflow id cannot collide.
    const idempotencyKey = idempotency ? sha256(`${workspace.id}:${idempotency}`) : undefined;
    if (idempotencyKey) {
      const existingId = await getSignupIdempotency(idempotencyKey);
      if (existingId) {
        const existing = await getSignup(existingId);
        if (existing) {
          const live = existing.status === 'pending' && existing.expiresAt > Date.now();
          const replayToken = live ? revealSignupToken(existing) : null;
          const signupUrl = replayToken
            ? signupUrlFor(replayToken, env.OAUTH_BASE_URL)
            : undefined;
          const delivery = existing.deliveryVia ? deliverySummary(existing) : undefined;
          reply.code(200).send({
            ok: true,
            duplicate: true,
            signup: publicSignup(existing),
            ...(signupUrl ? { signupUrl } : {}),
            ...(delivery ? { delivery } : {}),
            // No URL means the caller must use a new eventId: the link was already consumed,
            // revoked or expired, or it predates sealed-token replay.
            ...(signupUrl ? {} : { retryable: true }),
          });
          return;
        }
        await deleteSignupIdempotency(idempotencyKey);
      }
    }

    const emailKey = `email:${value.email}`;
    if ((await getSignupAttempts(emailKey)) >= MAX_PER_EMAIL_PER_WINDOW) {
      reply.code(429).send({ error: 'too many signup links for that email — try again later' });
      return;
    }
    const workspaceHourKey = `workspace:${workspace.id}:${Math.floor(Date.now() / 3_600_000)}`;
    if ((await getSignupAttempts(workspaceHourKey)) >= MAX_PER_WORKSPACE_PER_HOUR) {
      reply.code(429).send({ error: 'too many signup links for that workspace — try again later' });
      return;
    }
    await bumpSignupAttempts(emailKey, EMAIL_WINDOW_SECONDS);
    await bumpSignupAttempts(workspaceHourKey, 3600);

    try {
      const result = await createSignupInvite({
        workspace,
        email: value.email,
        name: value.name,
        role: value.role,
        expiresInHours: value.expiresInHours,
        metadata: value.metadata,
        createdBy: 'signup-webhook',
        sourceIp: req.ip,
        sendEmail: value.sendEmail,
      });
      if (idempotencyKey) {
        try {
          await saveSignupIdempotency(idempotencyKey, result.record.id);
        } catch (err) {
          // The link and email exist; losing the dedupe pointer must not fail the request.
          logger.warn(
            { err: (err as Error).message, signupId: result.record.id },
            'signup idempotency key not saved',
          );
        }
      }
      logger.info(
        { signupId: result.record.id, workspaceId: workspace.id, delivery: result.delivery.via },
        'signup link created',
      );
      reply.code(201).send({
        ok: true,
        signup: publicSignup(result.record),
        // Link-return is the primary contract. Email is an optional extra.
        signupUrl: result.signupUrl,
        ...(value.sendEmail ? { delivery: result.delivery } : {}),
      });
    } catch (err) {
      if (err instanceof SignupError) {
        reply.code(err.status).send({ error: err.message, code: err.code });
        return;
      }
      logger.error(
        { err: (err as Error).message, workspaceId: workspace.id },
        'failed to create a signup link',
      );
      reply.code(500).send({ error: 'could not create the signup link' });
    }
  });
}

