import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { redis } from '../../queue/connection';
import { REDIS_KEYS } from '../../config/constants';
import { logger } from '../../lib/logger';
import { getConnection, saveConnection } from '../../domain/connectionStore';
import { buildGoogleAuthUrl, exchangeGoogleCode } from '../../oauth/googleOAuth';
import { buildGhlAuthUrl, exchangeGhlCode } from '../../oauth/ghlOAuth';
import {
  buildZoomAuthUrl,
  exchangeZoomCode,
  fetchZoomUser,
  zoomErrorDetail,
  zoomOAuthConfigured,
} from '../../oauth/zoomOAuth';
import { expiryFrom } from '../../video/zoomAuth';
import { applyCampaignZoomHost } from '../../domain/campaignZoom';
import { saveZoomAccount, saveZoomTokens } from '../../domain/zoomStore';
import { getCampaign } from '../../domain/campaignStore';
import { forgetZoomToken } from '../../video';
import { bootstrapConnection } from '../../domain/bootstrap';
import { getRequestWorkspace, requireRole } from '../middleware/requireAuth';
import { runInWorkspace } from '../../domain/workspaceContext';
import { DEFAULT_WORKSPACE_ID } from '../../domain/workspace';

const STATE_TTL_SECONDS = 600;

async function storeState(value: string): Promise<string> {
  const state = randomBytes(16).toString('hex');
  await redis.set(REDIS_KEYS.oauthState(state), value, 'EX', STATE_TTL_SECONDS);
  return state;
}

async function consumeState(state: string): Promise<string | null> {
  const connectionId = await redis.get(REDIS_KEYS.oauthState(state));
  if (connectionId) await redis.del(REDIS_KEYS.oauthState(state));
  return connectionId;
}

export async function oauthRoutes(app: FastifyInstance): Promise<void> {
  const adminGuard = { preHandler: requireRole('owner', 'admin') };

  // --- Google OAuth ---
  app.get('/oauth/google/start', adminGuard, async (req, reply) => {
    const connectionId = (req.query as { connectionId?: string }).connectionId;
    if (!connectionId) {
      reply.code(400).send({ error: 'connectionId is required' });
      return;
    }
    if (!(await getConnection(connectionId))) {
      reply.code(404).send({ error: 'connection not found' });
      return;
    }
    const state = await storeState(connectionId);
    return reply.redirect(buildGoogleAuthUrl(state));
  });

  app.get('/oauth/google/callback', async (req, reply) => {
    const { code, state } = req.query as { code?: string; state?: string };
    if (!code || !state) {
      reply.code(400).send({ error: 'missing code or state' });
      return;
    }
    const connectionId = await consumeState(state);
    if (!connectionId) {
      reply.code(400).send({ error: 'invalid or expired state' });
      return;
    }
    const conn = await getConnection(connectionId);
    if (!conn) {
      reply.code(404).send({ error: 'connection not found' });
      return;
    }

    try {
      const tokens = await exchangeGoogleCode(code);
      if (!tokens.refresh_token) {
        reply.code(400).send({ error: 'no refresh token returned; re-authorize with prompt=consent' });
        return;
      }
      conn.googleAuthType = 'oauth';
      conn.googleRefreshToken = tokens.refresh_token;
      conn.updatedAt = Date.now();
      await saveConnection(conn);

      try {
        await bootstrapConnection(connectionId);
      } catch (err) {
        logger.error({ connectionId, err: (err as Error).message }, 'bootstrap after Google OAuth failed');
      }
      return reply.redirect('/');
    } catch (err) {
      reply.code(500).send({ error: (err as Error).message });
    }
  });

  // --- GHL OAuth ---
  app.get('/oauth/ghl/start', adminGuard, async (req, reply) => {
    const connectionId = (req.query as { connectionId?: string }).connectionId;
    if (!connectionId) {
      reply.code(400).send({ error: 'connectionId is required' });
      return;
    }
    if (!(await getConnection(connectionId))) {
      reply.code(404).send({ error: 'connection not found' });
      return;
    }
    const state = await storeState(connectionId);
    return reply.redirect(buildGhlAuthUrl(state));
  });

  app.get('/oauth/ghl/callback', async (req, reply) => {
    const { code, state } = req.query as { code?: string; state?: string };
    if (!code || !state) {
      reply.code(400).send({ error: 'missing code or state' });
      return;
    }
    const connectionId = await consumeState(state);
    if (!connectionId) {
      reply.code(400).send({ error: 'invalid or expired state' });
      return;
    }
    const conn = await getConnection(connectionId);
    if (!conn) {
      reply.code(404).send({ error: 'connection not found' });
      return;
    }

    try {
      const tokens = await exchangeGhlCode(code);
      conn.ghlAuthType = 'oauth';
      conn.ghlAccessToken = tokens.access_token;
      if (tokens.refresh_token) conn.ghlRefreshToken = tokens.refresh_token;
      if (tokens.locationId) conn.ghlLocationId = tokens.locationId;
      conn.updatedAt = Date.now();
      await saveConnection(conn);
      return reply.redirect('/');
    } catch (err) {
      reply.code(500).send({ error: (err as Error).message });
    }
  });

  // --- Zoom user OAuth (user-managed General App) ---
  // Accounts are authorised for a campaign, so the state carries the campaign id. The `zoom:` prefix
  // keeps a Google state from being replayed here.
  app.get('/oauth/zoom/start', adminGuard, async (req, reply) => {
    const { campaignId } = req.query as { campaignId?: string };

    if (!zoomOAuthConfigured()) {
      // A browser lands here directly from the campaign card, so say what is missing instead of
      // failing inside the URL builder.
      reply.code(400).send({
        error:
          'Zoom sign-in is not set up yet. Create a General App in the Zoom App Marketplace, then set ZOOM_OAUTH_CLIENT_ID and ZOOM_OAUTH_CLIENT_SECRET.',
      });
      return;
    }

    if (campaignId && !(await getCampaign(campaignId))) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }

    // Without a campaign this simply adds the host to the workspace pool, ready to be picked later.
    const workspaceId = getRequestWorkspace(req).workspaceId;
    const state = await storeState(
      campaignId ? `zoom:campaign:${campaignId}` : `zoom:pool:${workspaceId}`,
    );
    try {
      return reply.redirect(buildZoomAuthUrl(state));
    } catch (err) {
      reply.code(500).send({ error: (err as Error).message });
    }
  });

  app.get('/oauth/zoom/callback', async (req, reply) => {
    const { code, state } = req.query as { code?: string; state?: string };
    if (!code || !state) {
      reply.code(400).send({ error: 'missing code or state' });
      return;
    }

    const stored = await consumeState(state);
    if (!stored || !stored.startsWith('zoom:')) {
      reply.code(400).send({ error: 'invalid or expired state' });
      return;
    }

    const scope = stored.slice('zoom:'.length);
    const campaignId = scope.startsWith('campaign:') ? scope.slice('campaign:'.length) : undefined;
    const campaign = campaignId ? await getCampaign(campaignId) : null;
    if (campaignId && !campaign) {
      reply.code(404).send({ error: 'campaign not found' });
      return;
    }
    const workspaceId = campaign?.workspaceId
      || (scope.startsWith('pool:') ? scope.slice('pool:'.length) : DEFAULT_WORKSPACE_ID);

    try {
      return await runInWorkspace({ workspaceId, role: 'owner' }, async () => {
        const tokens = await exchangeZoomCode(code);
        if (!tokens.refresh_token) {
          reply.code(400).send({
            error: 'Zoom did not return a refresh token — remove the app from Zoom and connect again',
          });
          return;
        }

        const user = await fetchZoomUser(tokens.access_token);

        // No report probe here on purpose: the users-report endpoint needs a scope attendance never
        // uses. The first sync's participants call decides, and records Zoom's own reason if refused.
        forgetZoomToken(user.id);

        await saveZoomTokens(user.id, {
          refreshToken: tokens.refresh_token,
          accessToken: tokens.access_token,
          expiresAt: expiryFrom(Date.now(), tokens.expires_in),
        });
        await saveZoomAccount({
          userId: user.id,
          workspaceId,
          email: user.email,
          displayName: user.displayName,
          connectedAt: Date.now(),
          reportAccess: 'unknown',
        });

        // Authorising from a campaign attaches that host to it, and stamps its linked video call, so
        // the operator does not have to pick from a list immediately afterwards.
        if (campaign) {
          await applyCampaignZoomHost({ campaign, zoomUserId: user.id });
        }

        return reply.redirect('/');
      });
    } catch (err) {
      reply.code(500).send({ error: zoomErrorDetail(err) });
    }
  });
}
