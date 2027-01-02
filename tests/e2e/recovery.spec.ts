import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * The recovery-code screens (docs/design/recovery.md, slice 4.6 A).
 *
 * Every recovery call is answered here and never reaches the database or the function: no code is made for the suite's account, no authenticator is
 * removed and no audit row is written. What the database and the function do is proved by the policy suite and by their own tests; this is what the
 * screens do with their answers.
 */

const CODES = ['7KQ3MXW9PD', 'H2R8V6NJTC', 'Y4B9FK3MQW', 'P8D2XRV7HN', 'C6JW49TQKM', 'N3HY8B2FXR', 'T9VK2M6PDJ', 'W5QC7H8YNB', 'D4MX93KRVT', 'R7FN2JC6WH'];

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' };

function answer(route: Route, status: number, body: unknown) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  return route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
}

async function codesRead(page: Page, rows: unknown[]) {
  await page.route('**/rest/v1/recovery_code*', (route) => answer(route, 200, rows));
}

function row(n: number, used: boolean) {
  return { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, created_at: '2026-12-11T10:00:00Z', used_at: used ? '2026-12-12T10:00:00Z' : null, retired_at: null };
}

const MADE = '2026-12-11T10:00:00Z';

/** This device owes a tick for the set made then, as it would had that set been shown here and the tab closed. Once per page, so a reload keeps what the app did. */
async function owesATick(page: Page, madeAt: string) {
  const mark = JSON.stringify({ email: process.env['E2E_EMAIL'] ?? '', madeAt });
  await page.addInitScript((value) => {
    if (sessionStorage.getItem('e2e-marked') === null) {
      localStorage.setItem('famfinast:recovery-unconfirmed', value);
      sessionStorage.setItem('e2e-marked', '1');
    }
  }, mark);
}

const tenRows = () => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => row(n, false));

test('a set that was never ticked as kept is made again, and Done waits for the tick', async ({ page }) => {
  await owesATick(page, MADE);
  await codesRead(page, tenRows());
  await page.route('**/rest/v1/rpc/generate_recovery_codes*', (route) => answer(route, 200, CODES));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Keep these recovery codes' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')).toHaveCount(10);
  await expect(page.getByText('7KQ3M-XW9PD')).toBeVisible();
  await expect(page.getByText('Shown once. Your earlier codes no longer work.')).toBeVisible();

  const done = page.getByRole('button', { name: 'Done' });
  await expect(done).toBeDisabled();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('famfinast-recovery-codes.txt');
  await expect(done).toBeDisabled();

  // Printed from the dark theme, it is still black on the paper: nothing filled, and no dark canvas behind it.
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const printed = await page.evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector) as Element);
    return { scheme: style('html').colorScheme, ground: style('body').backgroundColor, ink: style('.codes-box li').color };
  });
  expect(printed).toEqual({ scheme: 'light', ground: 'rgba(0, 0, 0, 0)', ink: 'rgb(0, 0, 0)' });
  await expect(page.getByRole('button', { name: 'Download' })).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('recovery-printed.png'), fullPage: true });
  await page.emulateMedia({ media: 'screen', colorScheme: null });

  // At the boards' width the ten sit two across and the page does not scroll sideways.
  await page.setViewportSize({ width: 375, height: 812 });
  const lefts = await page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem').evaluateAll((items) => items.map((li) => li.getBoundingClientRect().left));
  expect(new Set(lefts.map(Math.round)).size).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('recovery-codes.png'), fullPage: true });
  await page.getByRole('checkbox', { name: 'I have kept these somewhere other than this phone' }).check();
  await done.click();
  await expect(page.getByRole('group', { name: 'Screen' }).first()).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => localStorage.getItem('famfinast:recovery-unconfirmed'))).toBeNull();
});

test('a tick still owed for an older set leaves the set made since alone', async ({ page }) => {
  await owesATick(page, '2026-11-01T10:00:00Z');
  await codesRead(page, tenRows());
  let made = 0;
  await page.route('**/rest/v1/rpc/generate_recovery_codes*', (route) => {
    made += 1;
    return answer(route, 200, CODES);
  });

  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Screen' }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('famfinast:recovery-unconfirmed'))).toBeNull();
  expect(made).toBe(0);
});

test('codes that could not be made retire nothing, and the screen does not say otherwise', async ({ page }) => {
  await owesATick(page, MADE);
  await codesRead(page, tenRows());
  await page.route('**/rest/v1/rpc/generate_recovery_codes*', (route) => answer(route, 500, { message: 'Could not make them.' }));

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('no longer work')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue without codes' }).click();
  await expect(page.getByRole('group', { name: 'Screen' }).first()).toBeVisible({ timeout: 20_000 });
});

test('Profile says how many codes are left and when they were made, and never a code', async ({ page }) => {
  await codesRead(page, [row(1, true), row(2, true), row(3, true), ...[4, 5, 6, 7, 8, 9, 10].map((n) => row(n, false))]);
  await page.goto('/#/profile');
  const signIn = page.getByRole('region', { name: 'Sign-in' });
  await expect(signIn.getByText('7 of 10 left')).toBeVisible({ timeout: 20_000 });
  await expect(signIn.getByText('Made 11 Dec 2026 · 3 used')).toBeVisible();
  await signIn.getByRole('button', { name: 'Make new codes' }).click();
  // A fresh authenticator code is asked for first; nothing is made without one.
  await expect(signIn.getByRole('button', { name: 'Show new codes' })).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('recovery-profile.png'), fullPage: true });
});

/**
 * The six-digit check is answered with the session the page already holds, and the sign-out is answered here: nothing is challenged, no token is
 * rotated (that would break the suite's saved sign-in) and no session is ended. What is returned is every sign-out the screen asked for.
 */
async function signOutAnswers(page: Page, status: number) {
  const asked: string[] = [];
  await page.route('**/auth/v1/factors/*/challenge', (route) => answer(route, 200, { id: 'e2e-challenge', type: 'totp', expires_at: 4102444800 }));
  await page.route('**/auth/v1/factors/*/verify', async (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, 204, null);
    const session = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
      return JSON.parse(localStorage.getItem(key ?? '') ?? 'null') as unknown;
    });
    return answer(route, 200, session);
  });
  await page.route('**/auth/v1/logout*', (route) => {
    if (route.request().method() !== 'OPTIONS') asked.push(new URL(route.request().url()).searchParams.get('scope') ?? '');
    return answer(route, status, status === 204 ? null : { message: 'Service unavailable' });
  });
  return asked;
}

async function askToSignOthersOut(page: Page) {
  await page.goto('/#/profile');
  const signIn = page.getByRole('region', { name: 'Sign-in' });
  await signIn.getByRole('button', { name: 'Sign out of all other devices' }).click({ timeout: 20_000 });
  await expect(signIn.getByLabel('Six-digit code')).toBeFocused();
  await signIn.getByLabel('Six-digit code').fill('123456');
  await signIn.getByRole('button', { name: 'Sign them out' }).click();
  return signIn;
}

test('Profile signs out every other device after a fresh code, and this one stays in', async ({ page }) => {
  const asked = await signOutAnswers(page, 204);
  const signIn = await askToSignOthersOut(page);
  await expect(signIn.getByRole('status')).toHaveText(/Signed out everywhere except here\. .*up to an hour\./);
  expect(asked).toEqual(['others']);
  await page.screenshot({ path: test.info().outputPath('other-devices.png'), fullPage: true });
  await expect(signIn.getByRole('button', { name: 'Sign out of all other devices' })).toBeFocused();
});

test('a sign-out that failed is not reported as done', async ({ page }) => {
  await signOutAnswers(page, 500);
  const signIn = await askToSignOthersOut(page);
  await expect(signIn.getByRole('alert')).toHaveText(/The other devices were not signed out\. Try again with a new code\./);
  await signIn.getByRole('button', { name: 'Cancel' }).click();
  await expect(signIn.getByRole('button', { name: 'Sign out of all other devices' })).toBeFocused();
  await expect(signIn.getByText('Signed out everywhere except here')).toHaveCount(0);
});

test('Overview tells an owner that a code was used, and the owner can dismiss it', async ({ page }) => {
  await page.route('**/rest/v1/audit_log*', (route) => {
    if (!route.request().url().includes('recovery_event')) return route.fallback();
    return answer(route, 200, [{ id: 1, at: new Date().toISOString(), member_id: '00000000-0000-4000-8000-0000000000ff' }]);
  });
  await page.goto('/#/overview');
  const notice = page.getByText(/^A recovery code was used for a member on /);
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: test.info().outputPath('recovery-notice.png') });
  await page.getByRole('button', { name: 'Dismiss' }).first().click();
  await expect(notice).toHaveCount(0);
});

test.describe('at sign-in, with the password given and the authenticator lost', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a wrong code, then the pause, then an accepted one', async ({ page }) => {
    let reply: { status: number; body: unknown } = { status: 400, body: { error: 'That code is not right.', remaining: 3 } };
    await page.route('**/functions/v1/recover-sign-in', (route) => answer(route, reply.status, reply.body));

    await page.goto('/#/sign-in');
    await page.getByLabel('Email', { exact: true }).fill(process.env['E2E_EMAIL'] ?? '');
    await page.getByLabel('Password', { exact: true }).fill(process.env['E2E_PASSWORD'] ?? '');
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.getByRole('button', { name: 'Lost your phone? Use a recovery code' }).click();
    const field = page.getByLabel('Recovery code', { exact: true });
    const use = page.getByRole('button', { name: 'Use this code' });

    // A code that cannot be right is not sent.
    await field.fill('H2R8V-6NJTO');
    await use.click();
    await expect(page.getByText('Codes never use the letters I, L, O or U. Check your paper.')).toBeVisible();

    await field.fill('h2r8v-6njtc');
    await use.click();
    await expect(page.getByText('That code is not right. 3 more tries, then codes are paused for an hour.')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('recovery-wrong.png'), fullPage: true });

    reply = { status: 429, body: { error: 'Paused.', until: '2026-12-22T16:44:00.000Z' } };
    await use.click();
    await expect(page.getByRole('heading', { name: 'Recovery codes are paused' })).toBeVisible();
    await expect(page.getByText('For this account, until 10:14 pm.')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('recovery-paused.png'), fullPage: true });
    await page.getByRole('button', { name: 'Back to sign-in' }).click();

    reply = { status: 200, body: { ok: true, left: 6 } };
    await page.getByRole('button', { name: 'Lost your phone? Use a recovery code' }).click();
    await field.fill('H2R8V-6NJTC');
    await use.click();
    await expect(page.getByRole('heading', { name: 'Code accepted' })).toBeVisible();
    await expect(page.getByText('6 of 10')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('recovery-accepted.png'), fullPage: true });
    // Not pressed: "Set up my new authenticator" would start a real enrolment on the suite's account.
  });
});
