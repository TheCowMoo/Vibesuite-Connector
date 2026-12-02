import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRecord } from '../../src/domain/authStore';

const store = vi.hoisted(() => ({ users: new Map<string, UserRecord>(), saves: 0 }));

vi.mock('../../src/domain/authStore', () => ({
  getUser: vi.fn(async (id: string) => {
    const u = store.users.get(id);
    return u ? { ...u } : null;
  }),
  saveUser: vi.fn(async (u: UserRecord) => {
    store.saves++;
    store.users.set(u.id, { ...u });
  }),
}));

import { markWelcomeAnswered, welcomePending } from '../../src/domain/welcome';

function user(extra: Partial<UserRecord> = {}): UserRecord {
  return {
    id: 'u1', email: 'pat@example.com', emailLower: 'pat@example.com', name: 'Pat', role: 'viewer',
    status: 'active', passwordHash: 'x', createdAt: 1, ...extra,
  };
}

describe('first sign-in welcome', () => {
  beforeEach(() => {
    store.users.clear();
    store.saves = 0;
  });

  it('is offered until the person answers, and never when signed out', () => {
    expect(welcomePending(user())).toBe(true);
    expect(welcomePending(user({ welcomeAnsweredAt: 5 }))).toBe(false);
    expect(welcomePending(null)).toBe(false);
  });

  it('remembers the answer on the user record, so it is not offered again on another device', async () => {
    store.users.set('u1', user());
    expect(await markWelcomeAnswered('u1', 1000)).toBe(true);
    expect(store.users.get('u1')!.welcomeAnsweredAt).toBe(1000);
    expect(welcomePending(store.users.get('u1'))).toBe(false);
  });

  it('keeps the first answer and does not rewrite the record', async () => {
    store.users.set('u1', user({ welcomeAnsweredAt: 500 }));
    await markWelcomeAnswered('u1', 2000);
    expect(store.users.get('u1')!.welcomeAnsweredAt).toBe(500);
    expect(store.saves).toBe(0);
  });

  it('ignores an unknown user', async () => {
    expect(await markWelcomeAnswered('nobody')).toBe(false);
  });
});
