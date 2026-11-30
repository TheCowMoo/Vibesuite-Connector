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

  const globToRegExp = (pattern: string) =>
    new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');

  const redis = {
    get: async (key: string) => strings.get(key) ?? null,
    set: async (...args: unknown[]) => { apply({ name: 'set', args }); return 'OK'; },
    del: async (...keys: string[]) => {
      keys.forEach((key) => {
        strings.delete(key);
        sets.delete(key);
        hashes.delete(key);
      });
      return keys.length;
    },
    smembers: async (key: string) => Array.from(readSet(key)),
    sadd: async (...args: unknown[]) => { apply({ name: 'sadd', args }); return 1; },
    srem: async (...args: unknown[]) => { apply({ name: 'srem', args }); return 1; },
    hgetall: async (key: string) => Object.fromEntries(readHash(key)),
    hdel: async (...args: unknown[]) => { apply({ name: 'hdel', args }); return 1; },
    scan: async (_cursor: string, _match: string, pattern: string) => {
      const regex = globToRegExp(pattern);
      const keys = [
        ...Array.from(strings.keys()),
        ...Array.from(sets.keys()),
        ...Array.from(hashes.keys()),
      ].filter((key) => regex.test(key));
      return ['0', Array.from(new Set(keys))] as [string, string[]];
    },
    multi,
  };
  return {
    redis,
    reset: () => { sets.clear(); strings.clear(); hashes.clear(); },
    seed: (key: string, value: string) => { strings.set(key, value); },
    seedSet: (key: string, values: string[]) => { sets.set(key, new Set(values)); },
    exists: (key: string) => strings.has(key) || sets.has(key) || hashes.has(key),
    members: (key: string) => Array.from(readSet(key)),
  };
});

vi.mock('../../src/queue/connection', () => ({ redis: mem.redis }));

import { purgeWorkspaceData } from '../../src/domain/workspaceData';
import { REDIS_KEYS } from '../../src/config/constants';

describe('workspace purge', () => {
  beforeEach(() => mem.reset());

  it('deletes only the archived workspace records and membership pointers', async () => {
    mem.seed(REDIS_KEYS.workspace('ws-a'), JSON.stringify({ id: 'ws-a', name: 'A' }));
    mem.seed(REDIS_KEYS.workspace('ws-b'), JSON.stringify({ id: 'ws-b', name: 'B' }));
    mem.seedSet(REDIS_KEYS.workspacesIndex(), ['ws-a', 'ws-b']);

    mem.seedSet(REDIS_KEYS.workspaceMembers('ws-a'), ['u1']);
    mem.seed(REDIS_KEYS.workspaceMember('ws-a', 'u1'), JSON.stringify({
      workspaceId: 'ws-a', userId: 'u1', role: 'owner', status: 'active', joinedAt: 1,
    }));
    mem.seedSet(REDIS_KEYS.userWorkspaces('u1'), ['ws-a', 'ws-b']);

    mem.seedSet(REDIS_KEYS.workspaceConnections('ws-a'), ['c1']);
    mem.seed(REDIS_KEYS.connection('c1'), JSON.stringify({ id: 'c1', workspaceId: 'ws-a' }));
    mem.seed(REDIS_KEYS.connectionSecrets('c1'), 'encrypted');
    mem.seedSet(REDIS_KEYS.workspaceConnections('ws-b'), ['c2']);
    mem.seed(REDIS_KEYS.connection('c2'), JSON.stringify({ id: 'c2', workspaceId: 'ws-b' }));

    mem.seedSet(REDIS_KEYS.workspaceLists('ws-a'), ['l1']);
    mem.seed(REDIS_KEYS.list('l1'), JSON.stringify({ id: 'l1', workspaceId: 'ws-a' }));
    mem.seedSet(REDIS_KEYS.workspaceLists('ws-b'), ['l2']);
    mem.seed(REDIS_KEYS.list('l2'), JSON.stringify({ id: 'l2', workspaceId: 'ws-b' }));

    mem.seedSet(REDIS_KEYS.workspaceCampaigns('ws-a'), ['cp1']);
    mem.seed(REDIS_KEYS.campaign('cp1'), JSON.stringify({ id: 'cp1', workspaceId: 'ws-a', senders: [] }));
    mem.seed(REDIS_KEYS.campaignRecipients('cp1'), '{}');

    mem.seedSet(REDIS_KEYS.workspaceSessions('ws-a'), ['s1']);
    mem.seed(REDIS_KEYS.session('s1'), JSON.stringify({ id: 's1', workspaceId: 'ws-a' }));
    mem.seed(REDIS_KEYS.attendance('s1'), '{}');

    mem.seedSet(REDIS_KEYS.workspaceInvites('ws-a'), ['i1']);
    mem.seed(REDIS_KEYS.invite('i1'), JSON.stringify({ id: 'i1', workspaceId: 'ws-a' }));

    mem.seedSet(REDIS_KEYS.workspaceInviteSchedules('ws-a'), ['sch1']);
    mem.seed(REDIS_KEYS.inviteSchedule('sch1'), JSON.stringify({ id: 'sch1', workspaceId: 'ws-a' }));

    mem.seedSet(REDIS_KEYS.authInvites(), ['ti1', 'ti2']);
    mem.seed(REDIS_KEYS.authInvite('ti1'), JSON.stringify({ id: 'ti1', workspaceId: 'ws-a' }));
    mem.seed(REDIS_KEYS.authInvite('ti2'), JSON.stringify({ id: 'ti2', workspaceId: 'ws-b' }));

    mem.seedSet(REDIS_KEYS.workspaceSignups('ws-a'), ['su1']);
    mem.seed(REDIS_KEYS.authSignup('su1'), JSON.stringify({
      id: 'su1', workspaceId: 'ws-a', emailLower: 'a@x.com', tokenHash: 'sh1',
    }));
    mem.seed(REDIS_KEYS.authSignupToken('sh1'), 'su1');
    mem.seed(REDIS_KEYS.authSignupByEmail('a@x.com'), 'su1');

    mem.seedSet(REDIS_KEYS.workspaceKnowledgeIndex('ws-a'), ['k1']);
    mem.seed(REDIS_KEYS.knowledgeDoc('k1'), JSON.stringify({ id: 'k1', workspaceId: 'ws-a' }));
    mem.seedSet(REDIS_KEYS.workspaceZoomAccounts('ws-a'), ['z1']);
    mem.seed(REDIS_KEYS.zoomAccount('z1'), JSON.stringify({ userId: 'z1', workspaceId: 'ws-a' }));
    mem.seed(REDIS_KEYS.zoomAccountTokens('z1'), 'tokens');

    mem.seed(REDIS_KEYS.workspaceAiSettings('ws-a'), '{}');
    mem.seed(REDIS_KEYS.workspaceAudit('ws-a'), '[]');

    const report = await purgeWorkspaceData('ws-a');

    expect(report.records).toMatchObject({
      connections: 1,
      lists: 1,
      campaigns: 1,
      sessions: 1,
      invites: 1,
      scheduledInvites: 1,
      knowledge: 1,
      zoomAccounts: 1,
      members: 1,
      teamInvites: 1,
      signups: 1,
    });

    expect(mem.exists(REDIS_KEYS.workspace('ws-a'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.connection('c1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.connectionSecrets('c1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.campaign('cp1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.session('s1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.workspaceAiSettings('ws-a'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.authInvite('ti1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.authInvite('ti2'))).toBe(true);
    expect(mem.members(REDIS_KEYS.authInvites())).toEqual(['ti2']);
    expect(mem.exists(REDIS_KEYS.authSignup('su1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.authSignupToken('sh1'))).toBe(false);
    expect(mem.exists(REDIS_KEYS.authSignupByEmail('a@x.com'))).toBe(false);

    expect(mem.exists(REDIS_KEYS.workspace('ws-b'))).toBe(true);
    expect(mem.exists(REDIS_KEYS.connection('c2'))).toBe(true);
    expect(mem.exists(REDIS_KEYS.list('l2'))).toBe(true);
    expect(mem.members(REDIS_KEYS.workspacesIndex())).toEqual(['ws-b']);
    expect(mem.members(REDIS_KEYS.userWorkspaces('u1'))).toEqual(['ws-b']);
  });
});

