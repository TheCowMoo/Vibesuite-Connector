import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Campaign } from '../../src/domain/campaign';
import type { StatsOverview } from '../../src/domain/statsOverview';
import type { VerificationSummary } from '../../src/domain/emailVerificationPolicy';

vi.mock('../../src/config/env', () => ({
  env: {
    LOG_LEVEL: 'silent',
    NODE_ENV: 'test',
    CAMPAIGN_TICK_INTERVAL_MS: 300000,
    CAMPAIGN_DEFAULT_DAILY_CAP: 800,
    CAMPAIGN_DEFAULT_MIN_DELAY_MS: 5000,
    CAMPAIGN_COOLDOWN_ON_ERRORS: 3,
    CAMPAIGN_COOLDOWN_HOURS: 24,
  },
}));

vi.mock('../../src/domain/connectionStore', () => ({ listConnections: vi.fn() }));
vi.mock('../../src/domain/senderStore', () => ({
  getSenderGauge: vi.fn(),
  getSenderHistory: vi.fn(),
  getSenderProfile: vi.fn(),
  saveSenderProfile: vi.fn(),
}));
vi.mock('../../src/domain/campaignStore', () => ({
  getCampaign: vi.fn(),
  listCampaigns: vi.fn(),
  saveCampaign: vi.fn(),
}));
vi.mock('../../src/domain/campaignStatsCollect', () => ({ collectCampaignStats: vi.fn() }));
vi.mock('../../src/domain/campaignVerification', () => ({ collectCampaignVerification: vi.fn() }));
vi.mock('../../src/domain/statsCollect', () => ({ collectStatsOverview: vi.fn() }));
vi.mock('../../src/domain/copyPatternsCollect', () => ({ collectCopyPatterns: vi.fn() }));
vi.mock('../../src/domain/aiSettings', () => ({ getAiSettings: vi.fn() }));
vi.mock('../../src/lib/ai', () => ({ generateJson: vi.fn(), generateText: vi.fn() }));
vi.mock('../../src/domain/advisorStore', () => ({
  appendApplyLog: vi.fn(),
  getAnalysis: vi.fn(),
  getApplyLog: vi.fn(),
  saveAnalysis: vi.fn(),
}));

import { analyzeAdvisor, collectAdvisorSnapshot } from '../../src/domain/advisor';
import { listConnections } from '../../src/domain/connectionStore';
import { getSenderGauge, getSenderHistory } from '../../src/domain/senderStore';
import { listCampaigns } from '../../src/domain/campaignStore';
import { collectCampaignStats } from '../../src/domain/campaignStatsCollect';
import { collectCampaignVerification } from '../../src/domain/campaignVerification';
import { collectStatsOverview } from '../../src/domain/statsCollect';
import { collectCopyPatterns } from '../../src/domain/copyPatternsCollect';
import { saveAnalysis } from '../../src/domain/advisorStore';

const connectionsMock = listConnections as unknown as ReturnType<typeof vi.fn>;
const gaugeMock = getSenderGauge as unknown as ReturnType<typeof vi.fn>;
const historyMock = getSenderHistory as unknown as ReturnType<typeof vi.fn>;
const campaignsMock = listCampaigns as unknown as ReturnType<typeof vi.fn>;
const statsMock = collectCampaignStats as unknown as ReturnType<typeof vi.fn>;
const verificationMock = collectCampaignVerification as unknown as ReturnType<typeof vi.fn>;
const overviewMock = collectStatsOverview as unknown as ReturnType<typeof vi.fn>;
const patternsMock = collectCopyPatterns as unknown as ReturnType<typeof vi.fn>;
const saveAnalysisMock = saveAnalysis as unknown as ReturnType<typeof vi.fn>;

const rawVerification: VerificationSummary = {
  total: 100,
  checked: 90,
  deliverable: 80,
  undeliverable: 5,
  doNotSend: 1,
  catchAll: 3,
  unknown: 1,
  unchecked: 10,
};

const campaign = {
  id: 'camp-secret-id',
  name: 'Secret launch',
  status: 'active',
  listId: 'list-secret',
  sessionId: 'sess-secret',
  segments: [],
  event: { summary: 'Private event', start: '2026-11-12T10:00:00Z', end: '2026-11-12T11:00:00Z' },
  senders: [{ connectionId: 'conn-secret-id', enabled: true, priority: 5 }],
  distribution: { mode: 'even' },
  includeAlreadyInvited: false,
  createdAt: 1,
} as unknown as Campaign;

const funnel = {
  invited: 100,
  queued: 0,
  sent: 90,
  failed: 10,
  accepted: 20,
  declined: 5,
  tentative: 3,
  noResponse: 72,
  attended: 10,
  noShow: 5,
  failedRate: 10,
  rsvpRate: 28,
  acceptanceRate: 22.2,
  responseRate: 86.9,
  attendanceRate: 66.7,
};

const overview: StatsOverview = {
  days: 7,
  hasActivity: true,
  totals: {
    campaigns: 1,
    activeCampaigns: 1,
    invitations: 90,
    pending: 0,
    failed: 10,
    sessions: 1,
    attendances: 10,
    noShows: 5,
    acceptanceRate: 22.2,
    responseRate: 86.9,
    attendanceRate: 66.7,
  },
  rsvp: { accepted: 20, declined: 5, tentative: 3, noResponse: 72 },
  verification: rawVerification,
  daily: [{ date: '2026-11-18', sent: 90 }],
  byMailbox: [{
    connectionId: 'conn-secret-id',
    invited: 100,
    sent: 90,
    failed: 10,
    accepted: 20,
    declined: 5,
    tentative: 3,
    noResponse: 72,
    attended: 10,
    noShow: 5,
  }],
  topCampaigns: [{
    id: 'camp-secret-id',
    name: 'Secret launch',
    status: 'active',
    sent: 90,
    failed: 10,
    failedRate: 10,
    accepted: 20,
    tentative: 3,
    responseRate: 86.9,
    attended: 10,
    verification: rawVerification,
  }],
};


describe('collectAdvisorSnapshot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connectionsMock.mockResolvedValue([{ id: 'conn-secret-id' }]);
    gaugeMock.mockResolvedValue({
      profile: {
        enabled: true,
        mode: 'flat',
        dailyCap: 800,
        minDelayMs: 5000,
        window: { startHour: 9, endHour: 17, days: [1, 2, 3, 4, 5], timeZone: 'UTC' },
      },
      capToday: 800,
      sentToday: 0,
      failedToday: 0,
      sentThisHour: 0,
      state: { errorStreak: 0 },
      cooling: false,
    });
    historyMock.mockResolvedValue([]);
    campaignsMock.mockResolvedValue([campaign]);
    statsMock.mockResolvedValue({ funnel, hasAttendance: false });
    verificationMock.mockResolvedValue(rawVerification);
    overviewMock.mockResolvedValue(overview);
    patternsMock.mockResolvedValue(null);
  });

  it('labels every period aggregate and never puts identities in the snapshot', async () => {
    const { snapshot, targets } = await collectAdvisorSnapshot({ days: 7 });

    expect(snapshot.period!.days).toBe(7);
    expect(snapshot.mailboxes[0].label).toBe('Account A');
    expect(snapshot.campaigns[0].label).toBe('Campaign 1');
    expect(snapshot.period!.stats.byMailbox[0].label).toBe('Account A');
    expect(snapshot.period!.stats.topCampaigns[0].label).toBe('Campaign 1');
    expect(targets.mailboxes[0]).toEqual({ label: 'Account A', connectionId: 'conn-secret-id' });
    expect(targets.campaigns[0]).toMatchObject({
      label: 'Campaign 1',
      id: 'camp-secret-id',
      listId: 'list-secret',
      sessionId: 'sess-secret',
      status: 'active',
    });

    const wire = JSON.stringify(snapshot);
    for (const identity of ['Secret launch', 'Private event', 'conn-secret-id', 'camp-secret-id', 'list-secret', 'sess-secret']) {
      expect(wire).not.toContain(identity);
    }
    expect(overviewMock).toHaveBeenCalledWith(7, expect.any(Number), [campaign]);
  });

  it('stores the selected period on the one shared analysis', async () => {
    const analysis = await analyzeAdvisor({ days: 7 });

    expect(analysis.days).toBe(7);
    expect(analysis.snapshot.period!.days).toBe(7);
    expect(saveAnalysisMock).toHaveBeenCalledTimes(1);
    expect(saveAnalysisMock.mock.calls[0][0]).toMatchObject({
      days: 7,
      snapshot: { period: { days: 7 } },
    });
    expect(analysis.recommendations.some((r) => r.link?.view === 'campaign')).toBe(true);
  });
});

