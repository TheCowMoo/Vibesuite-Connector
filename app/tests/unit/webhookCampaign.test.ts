import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Campaign } from '../../src/domain/campaign';

const mocks = vi.hoisted(() => ({
  getCampaign: vi.fn(),
  getCampaignEventLink: vi.fn(),
  listCampaigns: vi.fn(),
}));
vi.mock('../../src/domain/campaignStore', () => mocks);

import { campaignForEvent, campaignForSession, campaignPayloadFields } from '../../src/domain/webhookCampaign';
import { buildWebhookPayload } from '../../src/ghl/webhooks';

function camp(over: Partial<Campaign>): Campaign {
  return {
    id: 'c1',
    name: 'Nov 10 webinar',
    status: 'active',
    listId: 'l1',
    segments: [],
    event: { summary: 'Join us live', start: '2026-11-10T10:00', end: '2026-11-10T11:00' },
    senders: [{ connectionId: 'acct1', enabled: true, priority: 5 }],
    distribution: { mode: 'even' },
    includeAlreadyInvited: false,
    createdAt: 1,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCampaignEventLink.mockResolvedValue(null);
  mocks.listCampaigns.mockResolvedValue([]);
});

describe('campaign name in webhook payloads', () => {
  it('uses the link stored when the invitation was sent, including the variant', async () => {
    mocks.getCampaignEventLink.mockResolvedValue({ campaignId: 'c1', variant: 'B' });
    mocks.getCampaign.mockResolvedValue(camp({}));
    const found = await campaignForEvent('acct1', { id: 'ev1', summary: 'Anything' });
    expect(found).toEqual({ campaignId: 'c1', campaignName: 'Nov 10 webinar', campaignVariant: 'B' });
  });

  it('falls back to the newest campaign sending from this account with the same subject', async () => {
    mocks.listCampaigns.mockResolvedValue([
      camp({ id: 'old', name: 'Oct webinar', startedAt: 10 }),
      camp({
        id: 'new',
        name: 'Nov 10 webinar',
        startedAt: 20,
        copyVariants: [{ id: 'A', summary: 'Join us live' }, { id: 'B', summary: 'Last seats' }],
      }),
      camp({ id: 'other', name: 'Other account', senders: [{ connectionId: 'acct2', enabled: true, priority: 5 }] }),
    ]);
    const found = await campaignForEvent('acct1', { id: 'ev-old', summary: 'Last seats' });
    expect(found).toEqual({ campaignId: 'new', campaignName: 'Nov 10 webinar', campaignVariant: 'B' });
  });

  it('returns null for an event no campaign sent, and the payload keeps the keys', async () => {
    expect(await campaignForEvent('acct1', { id: 'ev', summary: 'Personal meeting' })).toBeNull();
    expect(campaignPayloadFields(null)).toEqual({ campaignId: null, campaignName: null, campaignVariant: null });
  });

  it('finds the campaign behind a call', async () => {
    mocks.listCampaigns.mockResolvedValue([camp({ sessionId: 's1' })]);
    expect(await campaignForSession('s1')).toEqual({ campaignId: 'c1', campaignName: 'Nov 10 webinar' });
    expect(await campaignForSession('s2')).toBeNull();
  });

  it('puts the campaign name on the RSVP webhook payload', () => {
    const payload = buildWebhookPayload(
      {
        eventId: 'ev1',
        email: 'ada@example.com',
        newStatus: 'accepted',
        causedByCancellation: false,
        event: { id: 'ev1', summary: 'Join us live' },
      },
      { campaign: { campaignId: 'c1', campaignName: 'Nov 10 webinar' } },
    );
    expect(payload).toMatchObject({ campaignId: 'c1', campaignName: 'Nov 10 webinar', responseStatus: 'accepted' });
  });
});
