import type { GCalEvent } from '../google/types';
import type { Campaign } from './campaign';
import { getCampaign, getCampaignEventLink, listCampaigns } from './campaignStore';

/**
 * Which campaign a webhook is about, so a receiver can tell one webinar from another
 * ("Nov 10 webinar") without parsing invite subjects, which differ per A/B variant.
 */
export interface WebhookCampaign {
  campaignId: string;
  campaignName: string;
  /** The copy variant this invitation used, when known. */
  campaignVariant?: string;
}

function describe(camp: Campaign, variant?: string): WebhookCampaign {
  return { campaignId: camp.id, campaignName: camp.name, ...(variant ? { campaignVariant: variant } : {}) };
}

/**
 * The campaign behind a calendar event an RSVP came from.
 *
 * Events sent since this was added carry a stored link. Older ones fall back to the campaign that
 * sends from this account with the same subject (any variant); when several match, the most
 * recently started wins, since RSVPs come in for the newest send.
 */
export async function campaignForEvent(connectionId: string, event: GCalEvent): Promise<WebhookCampaign | null> {
  const link = await getCampaignEventLink(connectionId, event.id);
  if (link) {
    const camp = await getCampaign(link.campaignId);
    if (camp) return describe(camp, link.variant);
  }

  const summary = (event.summary ?? '').trim();
  if (!summary) return null;
  const matches = (await listCampaigns()).filter((c) => {
    if (!c.senders.some((s) => s.connectionId === connectionId)) return false;
    const subjects = [c.event.summary, ...(c.copyVariants ?? []).map((v) => v.summary)];
    return subjects.some((s) => (s ?? '').trim() === summary);
  });
  if (!matches.length) return null;
  matches.sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt));
  const camp = matches[0];
  const variant = (camp.copyVariants ?? []).find((v) => v.summary.trim() === summary)?.id;
  return describe(camp, variant);
}

/** The campaign whose audience is this call. With several, the most recently started one. */
export async function campaignForSession(sessionId: string): Promise<WebhookCampaign | null> {
  const linked = (await listCampaigns()).filter((c) => c.sessionId === sessionId);
  if (!linked.length) return null;
  linked.sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt));
  return describe(linked[0]);
}

/** Payload fields; null values so receivers can always map the keys. */
export function campaignPayloadFields(c: WebhookCampaign | null): Record<string, string | null> {
  return {
    campaignId: c?.campaignId ?? null,
    campaignName: c?.campaignName ?? null,
    campaignVariant: c?.campaignVariant ?? null,
  };
}
