import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = vi.hoisted(() => {
  const sets = new Map<string, Set<string>>();
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const readSet = (key: string) => sets.get(key) ?? new Set<string>();
  const readHash = (key: string) => hashes.get(key) ?? new Map<string, string>();
  const apply = (op: { name: string; args: unknown[] }) => {
    const [key, ...rest] = op.args as string[];
    if (op.name === 'sadd') {
      const set = sets.get(key) ?? new Set<string>();
      rest.forEach((member) => set.add(member));
      sets.set(key, set);
    } else if (op.name === 'srem') {
      const set = sets.get(key) ?? new Set<string>();
      rest.forEach((member) => set.delete(member));
      sets.set(key, set);
    } else if (op.name === 'set') {
      strings.set(key, String(rest[0]));
    } else if (op.name === 'hset') {
      const hash = hashes.get(key) ?? new Map<string, string>();
      hash.set(String(rest[0]), String(rest[1]));
      hashes.set(key, hash);
    } else if (op.name === 'hdel') {
      const hash = hashes.get(key) ?? new Map<string, string>();
      hash.delete(String(rest[0]));
      hashes.set(key, hash);
    } else if (op.name === 'del') {
      strings.delete(key);
      sets.delete(key);
      hashes.delete(key);
    }
  };
  const multi = () => {
    const ops: Array<{ name: string; args: unknown[] }> = [];
    const chain = {
      sadd: (...args: unknown[]) => { ops.push({ name: 'sadd', args }); return chain; },
      srem: (...args: unknown[]) => { ops.push({ name: 'srem', args }); return chain; },
      set: (...args: unknown[]) => { ops.push({ name: 'set', args }); return chain; },
      hset: (...args: unknown[]) => { ops.push({ name: 'hset', args }); return chain; },
      hdel: (...args: unknown[]) => { ops.push({ name: 'hdel', args }); return chain; },
      del: (...args: unknown[]) => { ops.push({ name: 'del', args }); return chain; },
      exec: async () => { ops.forEach(apply); return []; },
    };
    return chain;
  };
  const redis = {
    get: async (key: string) => strings.get(key) ?? null,
    set: async (...args: unknown[]) => { apply({ name: 'set', args }); return 'OK'; },
    smembers: async (key: string) => Array.from(readSet(key)),
    sadd: async (...args: unknown[]) => { apply({ name: 'sadd', args }); return 1; },
    srem: async (...args: unknown[]) => { apply({ name: 'srem', args }); return 1; },
    hset: async (...args: unknown[]) => { apply({ name: 'hset', args }); return 1; },
    hdel: async (...args: unknown[]) => { apply({ name: 'hdel', args }); return 1; },
    hgetall: async (key: string) => Object.fromEntries(readHash(key)),
    del: async (...args: unknown[]) => { apply({ name: 'del', args }); return 1; },
    multi,
  };
  return {
    redis,
    reset: () => { sets.clear(); strings.clear(); hashes.clear(); },
  };
});

vi.mock('../../src/queue/connection', () => ({ redis: mem.redis }));

import { createList, getList, listLists } from '../../src/domain/listStore';
import { createCampaign, getCampaign, listCampaigns } from '../../src/domain/campaignStore';
import { createSession, getSession, listSessions, type SessionRecord } from '../../src/domain/sessionStore';
import { createInviteRecord, getInvite, listInvites } from '../../src/domain/inviteStore';
import { addKnowledge, getAllKnowledge, listKnowledge } from '../../src/domain/knowledgeStore';
import type { Campaign } from '../../src/domain/campaign';
import { runInWorkspace } from '../../src/domain/workspaceContext';

const workspace = (workspaceId: string) => ({ workspaceId, role: 'owner' as const });

describe('workspace-scoped list storage', () => {
  beforeEach(() => mem.reset());

  it('never lists or reads another workspace’s contact list', async () => {
    const listA = await runInWorkspace(workspace('ws-a'), () =>
      createList('A leads', 'a@example.com', 'A', 1));
    const listB = await runInWorkspace(workspace('ws-b'), () =>
      createList('B leads', 'b@example.com', 'B', 1));

    const aLists = await runInWorkspace(workspace('ws-a'), () => listLists());
    const bLists = await runInWorkspace(workspace('ws-b'), () => listLists());

    expect(aLists.map((list) => list.name)).toEqual(['A leads']);
    expect(bLists.map((list) => list.name)).toEqual(['B leads']);
    expect(await runInWorkspace(workspace('ws-a'), () => getList(listB.id))).toBeNull();
    expect(await runInWorkspace(workspace('ws-b'), () => getList(listA.id))).toBeNull();
    expect((await runInWorkspace(workspace('ws-a'), () => getList(listA.id)))?.workspaceId).toBe('ws-a');
  });
});

function campaignInput(name: string): Omit<Campaign, 'id' | 'createdAt'> {
  return {
    name,
    status: 'draft',
    listId: 'l1',
    segments: [],
    event: { summary: 'Webinar', start: '2026-11-12T10:00:00Z', end: '2026-11-12T11:00:00Z', timeZone: 'UTC' },
    senders: [],
    distribution: { mode: 'even' },
    includeAlreadyInvited: false,
  } as unknown as Omit<Campaign, 'id' | 'createdAt'>;
}

describe('workspace-scoped campaign, call, invitation and document storage', () => {
  beforeEach(() => mem.reset());

  it('isolates campaigns and their direct lookups', async () => {
    const campA = await runInWorkspace(workspace('ws-a'), () => createCampaign(campaignInput('A campaign')));
    const campB = await runInWorkspace(workspace('ws-b'), () => createCampaign(campaignInput('B campaign')));

    const aCampaigns = await runInWorkspace(workspace('ws-a'), () => listCampaigns());
    const bCampaigns = await runInWorkspace(workspace('ws-b'), () => listCampaigns());

    expect(aCampaigns.map((campaign) => campaign.name)).toEqual(['A campaign']);
    expect(bCampaigns.map((campaign) => campaign.name)).toEqual(['B campaign']);
    expect(await runInWorkspace(workspace('ws-a'), () => getCampaign(campB.id))).toBeNull();
    expect(await runInWorkspace(workspace('ws-b'), () => getCampaign(campA.id))).toBeNull();
  });

  it('isolates calls and their direct lookups', async () => {
    const input = {
      provider: 'zoom',
      title: 'Call',
      startTime: '2026-11-12T10:00:00Z',
      endTime: '2026-11-12T11:00:00Z',
      connectionId: 'c1',
      externalId: 'meeting-1',
    } as unknown as Omit<SessionRecord, 'id' | 'status' | 'createdAt'>;
    const callA = await runInWorkspace(workspace('ws-a'), () => createSession({ ...input, externalId: 'a' }));
    const callB = await runInWorkspace(workspace('ws-b'), () => createSession({ ...input, externalId: 'b' }));

    expect((await runInWorkspace(workspace('ws-a'), () => listSessions())).map((s) => s.id)).toEqual([callA.id]);
    expect((await runInWorkspace(workspace('ws-b'), () => listSessions())).map((s) => s.id)).toEqual([callB.id]);
    expect(await runInWorkspace(workspace('ws-a'), () => getSession(callB.id))).toBeNull();
  });

  it('isolates invitation history', async () => {
    const base = {
      listId: 'l1',
      listName: 'Leads',
      segments: [],
      connectionId: 'c1',
      connectionName: 'Sender',
      summary: 'Webinar',
      start: '2026-11-12T10:00:00Z',
      end: '2026-11-12T11:00:00Z',
      recipientCount: 1,
      batches: [],
      status: 'sent' as const,
    };
    const inviteA = await runInWorkspace(workspace('ws-a'), () => createInviteRecord({ ...base, summary: 'A' }));
    const inviteB = await runInWorkspace(workspace('ws-b'), () => createInviteRecord({ ...base, summary: 'B' }));

    expect((await runInWorkspace(workspace('ws-a'), () => listInvites())).map((i) => i.id)).toEqual([inviteA.id]);
    expect((await runInWorkspace(workspace('ws-b'), () => listInvites())).map((i) => i.id)).toEqual([inviteB.id]);
    expect(await runInWorkspace(workspace('ws-a'), () => getInvite(inviteB.id))).toBeNull();
  });

  it('isolates documents and their retrieval context', async () => {
    await runInWorkspace(workspace('ws-a'), () => addKnowledge('A brief', 'A secret positioning'));
    await runInWorkspace(workspace('ws-b'), () => addKnowledge('B brief', 'B secret positioning'));

    const aDocs = await runInWorkspace(workspace('ws-a'), () => getAllKnowledge());
    const bDocs = await runInWorkspace(workspace('ws-b'), () => getAllKnowledge());
    const aSummaries = await runInWorkspace(workspace('ws-a'), () => listKnowledge());

    expect(aDocs.map((doc) => doc.name)).toEqual(['A brief']);
    expect(bDocs.map((doc) => doc.name)).toEqual(['B brief']);
    expect(aSummaries.map((doc) => doc.name)).toEqual(['A brief']);
    expect(aDocs[0].content).toContain('A secret');
    expect(bDocs[0].content).not.toContain('A secret');
  });
});

