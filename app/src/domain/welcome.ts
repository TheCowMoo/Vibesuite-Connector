import { getUser, saveUser, type UserRecord } from './authStore';

/**
 * The first-sign-in welcome, which offers the narrated walkthrough. It is offered once per person,
 * not per browser: the answer (watch or not now) is kept on the user record, so the offer does not
 * come back on a phone or a second computer.
 */
export function welcomePending(user: Pick<UserRecord, 'welcomeAnsweredAt'> | null | undefined): boolean {
  return !!user && !user.welcomeAnsweredAt;
}

/** Record that the person answered the welcome. Safe to call twice; the first answer is kept. */
export async function markWelcomeAnswered(userId: string, now = Date.now()): Promise<boolean> {
  const user = await getUser(userId);
  if (!user) return false;
  if (user.welcomeAnsweredAt) return true;
  user.welcomeAnsweredAt = now;
  await saveUser(user);
  return true;
}
