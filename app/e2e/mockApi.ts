import type { Page, Route } from '@playwright/test';

/**
 * A small in-browser stand-in for the API. Each test starts from sensible empty data for every
 * page, then overrides only what it is about. Calls are recorded so tests can assert on them.
 */

export type Role = 'owner' | 'admin' | 'member' | 'viewer';

export interface MockCall {
  method: string;
  path: string;
  body: unknown;
}

type Handler = (call: MockCall) => { status?: number; json: unknown } | unknown;

export const NOW = Date.UTC(2026, 11, 1, 2, 0);

export function me(role: Role, platformStaff = true) {
  return {
    enabled: true,
    authenticated: true,
    needsSetup: false,
    platformStaff,
    role,
    user: { id: 'u1', email: `${role}@example.com`, name: `Pat ${role}`, role },
    workspace: {
      id: 'w1', name: 'Acme Webinars', role,
      plan: { tier: 'growth', limits: { deliverabilityEnabled: true, aiEnabled: true, maxMembers: 10 } },
      branding: {},
    },
    workspaces: [{ id: 'w1', name: 'Acme Webinars', role }],
  };
}

export const overview = {
  days: 30,
  hasActivity: true,
  totals: {
    campaigns: 1, activeCampaigns: 1, invitations: 1200, pending: 40, failed: 3, sessions: 1,
    attendances: 90, noShows: 30, acceptanceRate: 41.2, responseRate: 80, attendanceRate: 75,
  },
  rsvp: { accepted: 300, declined: 120, tentative: 60, noResponse: 720 },
  verification: { total: 0, checked: 0, deliverable: 0, undeliverable: 0, doNotSend: 0, catchAll: 0, unknown: 0, unchecked: 0 },
  daily: [{ date: '2026-11-30', sent: 600 }, { date: '2026-12-01', sent: 600 }],
  byMailbox: [{ connectionId: 'c1', sent: 1200, failed: 3, accepted: 300, declined: 120, tentative: 60, noResponse: 720 }],
  topCampaigns: [{
    id: 'camp1', name: 'December Masterclass', status: 'active', sent: 1200, failed: 3, failedRate: 0.3,
    accepted: 300, tentative: 60, responseRate: 83, attended: 90,
  }],
};

export function draftCampaign(over: Record<string, unknown> = {}) {
  return {
    id: 'camp1',
    name: 'December Masterclass',
    status: 'draft',
    listId: 'list1',
    segments: [],
    event: { summary: 'Join our Masterclass', start: '2026-12-10T06:00:00.000Z', end: '2026-12-10T07:00:00.000Z', timeZone: 'UTC' },
    senders: [{ connectionId: 'c1', enabled: true, priority: 5, share: 100 }],
    distribution: { mode: 'even' },
    includeAlreadyInvited: false,
    createdAt: NOW - 3600000,
    counts: { total: 0, sent: 0, pending: 0, failed: 0 },
    perSender: [],
    ...over,
  };
}

const DEFAULTS: Record<string, unknown> = {
  'GET /api/connections': { connections: [{ id: 'c1', name: 'ann@acme.com', status: 'active', googleCalendarId: 'ann@acme.com', createdAt: NOW }] },
  'GET /api/integrations': { integrations: [] },
  'GET /api/campaigns': { campaigns: [] },
  'GET /api/lists': { lists: [{ id: 'list1', name: 'Leads', rowCount: 120, hasResult: true, createdAt: NOW }] },
  'GET /api/sessions': { sessions: [] },
  'GET /api/zoom/accounts': { accounts: [] },
  'GET /api/stats/overview': overview,
  'GET /api/senders': { senders: [] },
  'GET /api/team': { users: [], invites: [], audit: [], settings: {} },
  'GET /api/team/system-email': { settings: {}, defaults: { subject: '', body: '' }, placeholders: [] },
  'GET /api/team/digest': { settings: { enabled: false, weekday: 1, hour: 9, timeZone: 'UTC', includeAdmins: false }, recipients: [] },
  'GET /api/knowledge': { documents: [] },
};

export async function mockApi(page: Page, role: Role, overrides: Record<string, Handler | unknown> = {}) {
  const calls: MockCall[] = [];
  const table: Record<string, Handler | unknown> = { 'GET /api/auth/me': me(role), ...DEFAULTS, ...overrides };

  await page.route('**/api/**', async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = req.postData(); }
    const call = { method, path: url.pathname, body };
    calls.push(call);

    const key = `${method} ${url.pathname}`;
    let entry = table[key];
    if (entry === undefined) {
      // Prefix match for ids: "DELETE /api/campaigns/*".
      const wild = Object.keys(table).find((k) => k.endsWith('/*') && key.startsWith(k.slice(0, -1)));
      entry = wild ? table[wild] : undefined;
    }
    let status = 200;
    let json: unknown = entry === undefined ? (method === 'GET' ? {} : { ok: true }) : entry;
    if (typeof entry === 'function') {
      const out = (entry as Handler)(call) as { status?: number; json?: unknown } | undefined;
      if (out && typeof out === 'object' && 'json' in out) {
        status = out.status ?? 200;
        json = out.json;
      } else {
        json = out ?? {};
      }
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  });

  return calls;
}
