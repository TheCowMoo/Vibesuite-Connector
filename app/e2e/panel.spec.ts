import { expect, test } from '@playwright/test';
import { draftCampaign, me, mockApi, NOW } from './mockApi';

/*
 * Panel behaviour with a mocked API. Times are pinned to Manila so the time-zone labels are
 * predictable, and the clock is frozen so "is this in the past?" checks never drift.
 */
test.use({ timezoneId: 'Asia/Manila', locale: 'en-US' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
});

test.describe('view-only clients', () => {
  test('land on Statistics with a view-only badge and no setup pages', async ({ page }) => {
    await mockApi(page, 'viewer');
    await page.goto('/');
    await expect(page.locator('#view-stats')).toBeVisible();
    await expect(page.locator('#viewOnlyBadge')).toBeVisible();
    await expect(page.locator('.rail__link[data-view="connections"]')).toBeHidden();
    await expect(page.locator('.rail__link[data-view="lists"]')).toBeHidden();
    await expect(page.locator('.rail__link[data-view="settings"]')).toBeHidden();
  });

  test('cannot reach an admin page through a ?view= link', async ({ page }) => {
    await mockApi(page, 'viewer');
    await page.goto('/?view=team');
    await expect(page.locator('#view-stats')).toBeVisible();
    await expect(page.locator('#view-team')).toBeHidden();
  });
});

test('a ?view= link opens that page once, then the address is cleaned', async ({ page }) => {
  await mockApi(page, 'owner');
  await page.goto('/?view=stats');
  await expect(page.locator('#view-stats')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('an expired session sends the person back to sign in', async ({ page }) => {
  await mockApi(page, 'owner', {
    'GET /api/campaigns': () => ({ status: 401, json: { error: 'not authenticated' } }),
  });
  await page.goto('/');
  await expect(page.locator('#authGate')).toBeVisible();
  await expect(page.locator('#authTitle')).toHaveText(/sign in/i);
});

test.describe('Begin sending', () => {
  test('shows who, how many and from where before anything is sent', async ({ page }) => {
    const calls = await mockApi(page, 'owner', {
      'GET /api/campaigns': { campaigns: [draftCampaign()] },
      'GET /api/campaigns/camp1/plan': { total: 120, dailyCapacity: 60, finishDate: '2026-12-02', shortfall: 0, byDeadline: null },
      'POST /api/campaigns/camp1/start': { ok: true, recipients: 120 },
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Begin sending' }).click();

    const dialog = page.locator('#confirmBackdrop .modal');
    await expect(dialog.locator('#confirmTitle')).toHaveText('Ready to send to 120 people?');
    await expect(dialog).toContainText('Leads — everyone on the list');
    await expect(dialog).toContainText('ann@acme.com');
    await expect(dialog).toContainText('Manila time');
    expect(calls.some((c) => c.path.endsWith('/start'))).toBe(false);

    await dialog.getByRole('button', { name: 'Send 120 invitations' }).click();
    await expect.poll(() => calls.some((c) => c.method === 'POST' && c.path === '/api/campaigns/camp1/start')).toBe(true);
  });

  test('refuses to send to an empty audience', async ({ page }) => {
    const calls = await mockApi(page, 'owner', {
      'GET /api/campaigns': { campaigns: [draftCampaign()] },
      'GET /api/campaigns/camp1/plan': { total: 0, dailyCapacity: 0, shortfall: 0, byDeadline: null },
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Begin sending' }).click();
    const dialog = page.locator('#confirmBackdrop .modal');
    await expect(dialog.locator('#confirmTitle')).toHaveText(/can’t send yet/);
    await expect(dialog.locator('#confirmOk')).toBeHidden();
    // The dialog has two buttons named Close (the × and the footer button); use the footer one.
    await dialog.locator('#confirmCancel').click();
    expect(calls.some((c) => c.path.endsWith('/start'))).toBe(false);
  });

  test('warns when the event has already happened', async ({ page }) => {
    await mockApi(page, 'owner', {
      'GET /api/campaigns': { campaigns: [draftCampaign({ event: { summary: 'Old', start: '2026-11-20T06:00:00.000Z', end: '2026-11-20T07:00:00.000Z' } })] },
      'GET /api/campaigns/camp1/plan': { total: 10, dailyCapacity: 10, finishDate: '2026-12-01', shortfall: 0, byDeadline: null },
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Begin sending' }).click();
    await expect(page.locator('.send-summary__warn')).toContainText('event time is in the past');
  });
});

test('the campaign builder points at the field that needs fixing', async ({ page }) => {
  await mockApi(page, 'owner');
  await page.goto('/');
  await page.locator('#campaignNew').click();
  await page.locator('#campSave').click();

  const name = page.locator('#campName');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.field--error .field__error')).toHaveText('Give this campaign a name');

  await name.fill('December Masterclass');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.field--error')).toHaveCount(0);
});

test.describe('Undo after delete', () => {
  const overrides = {
    'GET /api/campaigns': { campaigns: [draftCampaign()] },
    'DELETE /api/campaigns/*': { ok: true },
  };

  async function deleteCampaign(page: import('@playwright/test').Page) {
    // Other pages keep their own (hidden) cards in the DOM, so open the menu on this campaign's card.
    await page.locator('.conn', { hasText: 'December Masterclass' }).locator('[data-menu-btn]').click();
    await page.locator('[data-action="campDelete"]').click();
    await page.locator('#confirmOk').click();
  }

  test('hides the campaign at once and brings it back on Undo', async ({ page }) => {
    const calls = await mockApi(page, 'owner', overrides);
    await page.goto('/');
    const card = page.locator('.conn', { hasText: 'December Masterclass' });
    await expect(card).toBeVisible();

    await deleteCampaign(page);
    await expect(card).toBeHidden();
    await page.locator('.toast__action', { hasText: 'Undo' }).click();
    await expect(card).toBeVisible();

    await page.clock.fastForward(15_000);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  test('deletes on the server once the Undo window passes', async ({ page }) => {
    const calls = await mockApi(page, 'owner', overrides);
    await page.goto('/');
    await deleteCampaign(page);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await page.clock.fastForward(10_500);
    await expect.poll(() => calls.some((c) => c.method === 'DELETE' && c.path === '/api/campaigns/camp1')).toBe(true);
  });
});

test('Campaign contacts keeps its filters folded until they are asked for', async ({ page }) => {
  await mockApi(page, 'owner');
  await page.goto('/?demo=1');
  await page.locator('.rail__link[data-view="campaign-crm"]').click();
  const fold = page.locator('#view-campaign-crm [data-crm-more]').first();
  await expect(fold).toBeVisible();
  await expect(fold.locator('[data-crm-filter="zoom"]')).toBeHidden();
  await fold.locator('summary').click();
  await expect(fold.locator('[data-crm-filter="zoom"]')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the Menu button lists every page and closes after one is chosen', async ({ page }) => {
    await mockApi(page, 'owner');
    await page.goto('/');
    const menu = page.locator('#navToggle');
    await expect(menu).toBeVisible();
    await expect(page.locator('.rail__group').first()).toBeHidden();

    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.rail__group').first()).toBeVisible();
    const team = page.locator('.rail__link[data-view="team"]');
    await expect(team).toBeInViewport();

    await team.click();
    await expect(page.locator('#view-team')).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.rail__group').first()).toBeHidden();
    // The strip scrolls to the page you are on, so its link is not left off-screen.
    await expect(team).toBeInViewport();
  });

  test('Statistics tables become labelled cards', async ({ page }) => {
    await mockApi(page, 'viewer');
    await page.goto('/');
    const table = page.locator('#view-stats table.map').first();
    await expect(table).toHaveClass(/map--labelled/);
    await expect(table.locator('thead')).toHaveCSS('position', 'absolute');
    const firstCell = table.locator('tbody td').first();
    await expect(firstCell).toHaveAttribute('data-label', /.+/);

    // Nothing on the page is wider than the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test('the weekly results email can be turned on from the Team page', async ({ page }) => {
  const calls = await mockApi(page, 'owner', {
    'PUT /api/team/digest': (call: { body: { enabled: boolean } }) => ({
      json: { ok: true, settings: call.body, recipients: ['client@acme.com'] },
    }),
  });
  await page.goto('/?view=team');
  await expect(page.locator('#digestRecipients')).toContainText('Nobody would get it yet');
  await page.locator('#digestEnabled').check();
  await page.locator('#digestWeekday').selectOption('5');
  await page.locator('#digestSave').click();

  await expect(page.locator('#digestRecipients')).toContainText('client@acme.com');
  const put = calls.find((c) => c.method === 'PUT' && c.path === '/api/team/digest');
  expect(put?.body).toMatchObject({ enabled: true, weekday: 5, hour: 9, timeZone: 'Asia/Manila' });
});

test.describe('clients (not platform staff)', () => {
  test('see no workspace switcher, no Settings, and no platform email setup', async ({ page }) => {
    await mockApi(page, 'owner', { 'GET /api/auth/me': me('owner', false) });
    await page.goto('/?view=settings');
    await expect(page.locator('#view-campaigns')).toBeVisible();
    await expect(page.locator('#workspaceWrap')).toBeHidden();
    await expect(page.locator('.rail__link[data-view="settings"]')).toBeHidden();
    await expect(page.locator('#railWorkspaceGroup')).toHaveText('Your team');

    await page.locator('.rail__link[data-view="team"]').click();
    await expect(page.locator('#digestCard')).toBeVisible();
    await expect(page.locator('#sysEmailToken')).toBeHidden();
  });

  test('never read about Settings they cannot open', async ({ page }) => {
    await mockApi(page, 'owner', {
      'GET /api/auth/me': me('owner', false),
      'GET /api/campaigns': () => ({ status: 400, json: { error: 'This workspace can run 2 active campaigns on the starter plan.' } }),
    });
    await page.goto('/');
    await expect(page.locator('#campaignsList')).toContainText('Your account can run 2 active campaigns on your plan.');
  });
});

test.describe('help and the narrated walkthrough', () => {
  test('the ? button opens the help menu', async ({ page }) => {
    await mockApi(page, 'owner');
    await page.goto('/');
    await page.locator('#helpWrap [data-menu-btn]').click();
    await expect(page.locator('#walkStart')).toBeVisible();
    await expect(page.locator('#tourStart')).toBeVisible();
  });

  test('plays cue by cue with captions, and never sends anything', async ({ page }) => {
    const calls = await mockApi(page, 'owner', {
      'GET /api/campaigns': { campaigns: [draftCampaign()] },
      'GET /api/campaigns/camp1/plan': { total: 120, dailyCapacity: 60, finishDate: '2026-12-02', shortfall: 0, byDeadline: null },
    });
    await page.goto('/');
    await page.locator('#helpWrap [data-menu-btn]').click();
    await page.locator('#walkStart').click();

    await expect(page.locator('.walk__caption')).toContainText('Welcome to Vibesuite Connect');
    await expect(page.locator('.walk__count')).toHaveText(/^1 \/ \d+$/);

    // No recordings in this test: each cue waits its reading time, so step with Next.
    for (let i = 0; i < 5; i++) await page.locator('[data-walk="next"]').click();
    await expect(page.locator('.walk__count')).toHaveText(/^6 \/ /);

    await page.keyboard.press('Escape');
    await expect(page.locator('.walk')).toHaveCount(0);
    expect(calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('preview'))).toEqual([]);
  });

  test('a /?walkthrough=1 link opens it paused on the first line', async ({ page }) => {
    await mockApi(page, 'owner');
    await page.goto('/?walkthrough=1');
    await expect(page.locator('.walk__caption')).toContainText('Welcome to Vibesuite Connect');
    await expect(page.locator('[data-walk="play"]')).toHaveAttribute('aria-label', 'Play');
    await expect(page).toHaveURL(/\/$/);
  });
});
