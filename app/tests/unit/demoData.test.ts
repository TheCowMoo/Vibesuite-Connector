import { describe, expect, it } from 'vitest';
import demo from '../../public/demoData.js';

const NOW = Date.UTC(2026, 11, 2, 12);
const get = (url: string) => demo.respond('GET', url, NOW);
const data = (url: string) => {
  const r = get(url);
  expect(r, url).toBeTruthy();
  return r!.data;
};

describe('demo data', () => {
  it('refuses every write, so a demo can never send, save or delete', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(demo.respond(method, '/api/campaigns/demo-camp-jan/start', NOW)).toEqual({ blocked: true });
    }
    expect(demo.respond('DELETE', '/api/lists/real-list-id', NOW)).toEqual({ blocked: true });
  });

  it('leaves sign-in and unknown reads to the server', () => {
    expect(get('/api/auth/me')).toBeNull();
    expect(demo.respond('POST', '/api/auth/logout', NOW)).toBeNull();
    expect(get('/api/info')).toBeNull();
    expect(get('/api/ai/settings')).toBeNull();
  });

  it('never sends a sample id to the server', () => {
    expect(get('/api/connections/demo-conn-1/snapshot')).toEqual({ data: {} });
  });

  it('has what every walkthrough chapter points at', () => {
    const campaigns = data('/api/campaigns').campaigns;
    const statuses = campaigns.map((c: { status: string }) => c.status);
    // Begin sending (draft), Pause (active) and a finished campaign with call results.
    expect(statuses).toEqual(expect.arrayContaining(['draft', 'active', 'completed']));
    expect(campaigns[0].status).toBe('active'); // first card: its menu has End sending
    expect(data('/api/connections').connections.every((c: { status: string }) => c.status === 'active')).toBe(true);
    expect(data('/api/lists').lists.some((l: { hasResult: boolean }) => l.hasResult)).toBe(true);
    expect(data('/api/senders').senders.length).toBeGreaterThan(0);
    expect(data('/api/knowledge').docs.length).toBeGreaterThan(0);
    expect(data('/api/sessions').sessions.some((s: { status: string }) => s.status === 'synced')).toBe(true);
    expect(data('/api/team').users.length).toBeGreaterThan(1);
    expect(data('/api/advisor').analysis.recommendations.length).toBeGreaterThan(0);
    expect(data('/api/stats/overview?days=30').hasActivity).toBe(true);
  });

  it('flags something in the pre-send summary of the draft campaign', () => {
    const plan = data('/api/campaigns/demo-camp-jan/plan');
    expect(plan.shortfall).toBeGreaterThan(0);
    expect(plan.total - plan.shortfall).toBe(plan.byDeadline);
  });

  it('dates everything relative to now', () => {
    const dec = data('/api/campaigns/demo-camp-dec').campaign;
    expect(Date.parse(dec.event.start)).toBeGreaterThan(NOW);
    const later = demo.respond('GET', '/api/campaigns/demo-camp-dec', NOW + 30 * 86400000)!.data.campaign;
    expect(Date.parse(later.event.start)).toBeGreaterThan(NOW + 30 * 86400000);
  });

  it('uses only reserved example domains for people', () => {
    const rows = data('/api/campaigns/demo-camp-nov/crm?limit=500').rows;
    for (const r of rows) expect(r.email).toMatch(/@example\.(com|org|net)$/);
  });

  it('call results add up', () => {
    const { attendance } = data('/api/sessions/demo-session-1');
    expect(attendance.attendedCount).toBe(attendance.attended.length);
    expect(attendance.noShowCount).toBe(attendance.noShow.length);
  });

  describe('campaign contacts', () => {
    const crm = (q: string) => data('/api/campaigns/demo-camp-nov/crm?' + q);

    it('opens on the campaign with call results', () => {
      expect(demo.preferredCrmCampaignId).toBe('demo-camp-nov');
      const d = crm('offset=0&limit=50');
      expect(d.hasAttendance).toBe(true);
      expect(d.session).toBeTruthy();
      expect(d.summary.people).toBe(d.total);
    });

    it('filters "said yes but didn’t join", the follow-up list the walkthrough describes', () => {
      const d = crm('rsvp=accepted&zoom=didnt_join');
      expect(d.total).toBeGreaterThan(0);
      expect(d.total).toBe(crm('').summary.yesButDidntJoin);
      for (const r of d.rows) {
        expect(r.rsvp).toBe('accepted');
        expect(r.zoom).toBe('didnt_join');
      }
    });

    it('searches, pages and sorts', () => {
      const one = crm('limit=1').rows[0];
      const found = crm('q=' + encodeURIComponent(one.email)).rows;
      expect(found.map((r: { email: string }) => r.email)).toEqual([one.email]);
      const page = crm('offset=10&limit=5');
      expect(page.rows).toHaveLength(5);
      expect(page.offset).toBe(10);
      const names = crm('limit=5000').rows.map((r: { name: string }) => r.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    it('has no two people with the same address', () => {
      const emails = crm('limit=5000').rows.map((r: { email: string }) => r.email);
      expect(new Set(emails).size).toBe(emails.length);
    });

    it('gives the person the walkthrough opens (first row) a full "What happened" story', () => {
      for (const id of ['demo-camp-nov', 'demo-camp-dec']) {
        const first = data(`/api/campaigns/${id}/crm?offset=0&limit=50`).rows[0];
        expect(first.verification.result, id).toBe('deliverable');
        expect(first.rsvp, id).toBe('accepted');
        expect(first.rsvpHistory.length, id).toBeGreaterThan(1);
        expect(first.ghlSync[0].ok, id).toBe(true);
      }
      expect(crm('limit=1').rows[0].zoom).toBe('attended');
    });
  });

  it('every count agrees: campaign card, contacts, call results and statistics', () => {
    const nov = data('/api/campaigns/demo-camp-nov').campaign;
    const crmNov = data('/api/campaigns/demo-camp-nov/crm?limit=1');
    expect(crmNov.total).toBe(nov.counts.total);
    expect(crmNov.summary.sent).toBe(nov.counts.sent);
    expect(crmNov.summary.failed).toBe(nov.counts.failed);
    const stats = data('/api/campaigns/demo-camp-nov/stats').stats;
    expect(stats.funnel.sent).toBe(nov.counts.sent);
    expect(stats.funnel.accepted).toBe(crmNov.summary.rsvp.accepted);
    expect(stats.funnel.noShow).toBe(crmNov.summary.yesButDidntJoin);
    const { attendance } = data('/api/sessions/demo-session-1');
    expect(attendance.invitedCount).toBe(nov.counts.sent);

    const dec = data('/api/campaigns/demo-camp-dec').campaign;
    expect(dec.counts.sent + dec.counts.pending + dec.counts.failed).toBe(dec.counts.total);
    expect(data('/api/campaigns/demo-camp-dec/plan').total).toBe(dec.counts.pending);

    const overview = data('/api/stats/overview?days=30');
    expect(overview.totals.invitations).toBe(nov.counts.sent + dec.counts.sent);
    expect(overview.daily.reduce((a: number, d: { sent: number }) => a + d.sent, 0)).toBe(overview.totals.invitations);
    // A week ago only December was sending.
    expect(data('/api/stats/overview?days=7').totals.invitations).toBe(dec.counts.sent);
  });
});

describe('sample business time zone', () => {
  it('is a New York business, so demos read the same on any computer', () => {
    expect(demo.timeZone).toBe('America/New_York');
    const camps = demo.respond('GET', '/api/campaigns', Date.now()) as { data: { campaigns: Array<{ event?: { timeZone?: string } }> } };
    for (const c of camps.data.campaigns) if (c.event) expect(c.event.timeZone).toBe('America/New_York');
  });
});
