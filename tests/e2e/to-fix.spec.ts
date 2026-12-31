import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * The To fix list's month facts (docs/roadmap.md slice 4.8). The reads it makes for them are answered here, so nothing depends on what the demo
 * household happens to hold, and nothing is written.
 */

/** The month before this one, in India, as the screen names it. */
function lastMonth(): string {
  const ist = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return new Date(ist.getFullYear(), ist.getMonth() - 1, 1).toLocaleString('en-GB', { month: 'long' });
}

async function openToFix(page: Page) {
  await page.goto('/#/overview?view=to-fix');
  await expect(page.getByRole('region', { name: 'To fix' }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 30_000 });
}

test('a month nobody has closed or stated is listed, with the way to close it', async ({ page }) => {
  await page.route('**/rest/v1/account?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/rest/v1/spend_statement*', (route) => route.fulfill({ json: [] }));
  await openToFix(page);
  await expect(page.getByText(`${lastMonth()} is not closed`)).toBeVisible();
  await expect(page.getByRole('link', { name: `Close ${lastMonth()}` })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('accounts that cannot be read are said, and are not read as nothing to fix', async ({ page }) => {
  await page.route('**/rest/v1/account?*', (route) => route.fulfill({ status: 500, json: { message: 'no' } }));
  await openToFix(page);
  await expect(page.getByText('Some of what this list is made of could not be read', { exact: false })).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('Overview says when the month and cards could not be read', async ({ page }) => {
  await page.route('**/rest/v1/close_without_card*', (route) => route.fulfill({ status: 500, json: { message: 'no' } }));
  await page.goto('/#/overview');
  await expect(page.getByText('The month and card statements could not be read', { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
