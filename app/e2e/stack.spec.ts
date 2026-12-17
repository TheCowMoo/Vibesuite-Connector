import { expect, test, type Page } from '@playwright/test';

/*
 * Full stack: real server, real Redis (a throwaway database, see playwright.config.ts).
 * Runs in order because each step builds on the last: first-run setup → owner signs in →
 * owner invites a client as view-only → the client accepts and sees only results.
 */
test.describe.configure({ mode: 'serial' });

const OWNER = { name: 'Owner Person', email: 'owner@e2e.test', password: 'correct-horse-battery-9' };
const CLIENT = { name: 'Client Person', email: 'client@e2e.test', password: 'another-long-passphrase-7' };
let inviteUrl = '';

async function fillAuth(page: Page, fields: Record<string, string>) {
  for (const [name, value] of Object.entries(fields)) {
    await page.locator(`#authForm input[name="${name}"]`).fill(value);
  }
  await page.locator('#authSubmit').click();
}

/**
 * Open the panel and sign in when it asks. The sign-in screen only appears after the panel has
 * asked the server who we are, so wait for that answer before looking for it; checking straight
 * after the page loads would skip signing in.
 */
async function openSignedIn(page: Page) {
  const whoAmI = page.waitForResponse((res) => res.url().includes('/api/auth/me'));
  await page.goto('/');
  await whoAmI;
  await expect(page.locator('#authGate, #view-campaigns:visible, #view-stats:visible').first()).toBeVisible();
  if (await page.locator('#authGate').isVisible()) {
    await fillAuth(page, { email: OWNER.email, password: OWNER.password });
    await expect(page.locator('#authGate')).toBeHidden();
  }
}

test('first run: create the owner account', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#authGate')).toBeVisible();
  await fillAuth(page, { name: OWNER.name, email: OWNER.email, password: OWNER.password, confirmPassword: OWNER.password });
  await expect(page.locator('#view-campaigns')).toBeVisible({ timeout: 15_000 });
});

test('owner signs in and invites a client as view-only', async ({ page }) => {
  await openSignedIn(page);
  await expect(page.locator('#view-campaigns')).toBeVisible();

  const res = await page.request.post('/api/team/invites', {
    data: { email: CLIENT.email, name: CLIENT.name, role: 'viewer' },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(res.ok()).toBe(true);
  inviteUrl = (await res.json()).inviteUrl;
  expect(inviteUrl).toContain('token=');
});

test('the client accepts and only sees results', async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const url = new URL(inviteUrl);
  await page.goto(`${baseURL}${url.pathname}${url.search}`);
  await fillAuth(page, { name: CLIENT.name, password: CLIENT.password, confirmPassword: CLIENT.password });

  await expect(page.locator('#view-stats')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#viewOnlyBadge')).toBeVisible();
  await expect(page.locator('.rail__link[data-view="connections"]')).toBeHidden();

  // The server refuses changes too, not just the UI.
  const res = await page.request.post('/api/campaigns', { data: {}, headers: { Origin: baseURL as string } });
  expect(res.status()).toBe(403);
  await context.close();
});

test('signing out returns to the sign-in screen', async ({ page }) => {
  await openSignedIn(page);
  await page.locator('#accountBtn').click();
  await page.getByRole('button', { name: /sign out/i }).click();
  await expect(page.locator('#authGate')).toBeVisible();
});
