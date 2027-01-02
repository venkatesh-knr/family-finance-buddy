import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { testName } from './created.ts';
import { choose } from './fields.ts';

/**
 * Money's search and filters, and copying an entry (docs/roadmap.md 5.8; the MoneySearch board). What matches and what is totalled is proved in
 * `src/features/money/search.test.ts`; here, that a person can reach it, that an entry just written is found, and that a copy fills the quick add.
 */

async function onMoney(page: Page) {
  await page.goto('/#/money');
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole('region', { name: 'Recent expenses' })).toBeVisible({ timeout: 20_000 });
}

const panel = (page: Page) => page.getByRole('region', { name: 'Search entries' });

async function openSearch(page: Page) {
  await page.getByRole('region', { name: 'Recent expenses' }).getByRole('button', { name: 'Search', exact: true }).click();
  await expect(panel(page).getByRole('status', { name: 'Results' })).toBeVisible({ timeout: 20_000 });
}

test('an entry is found by its payee, counted and totalled, and filtered out by kind; closing brings Recent back', async ({ page }) => {
  await onMoney(page);
  const payee = testName('search');
  await page.getByLabel(/^Amount \(/).fill('37.50');
  await page.getByLabel('Payee').fill(payee);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Recent expenses' })).toContainText(payee, { timeout: 20_000 });

  await openSearch(page);
  await expect(page.getByRole('region', { name: 'Recent expenses' })).toHaveCount(0);
  const box = panel(page).getByLabel('Payee, note or category');
  await expect(box).toBeFocused();
  await box.fill(payee.toUpperCase());
  const results = panel(page).getByRole('status', { name: 'Results' });
  await expect(results).toContainText('1 entry');
  await expect(results).toContainText('Spent ₹37.50');

  await choose(page, 'Kind', 'Moves', panel(page));
  await expect(results).toContainText('0 entries');
  await expect(panel(page)).toContainText('Nothing matches in this period.');

  await panel(page).getByRole('button', { name: 'Close search' }).click();
  await expect(page.getByRole('region', { name: 'Recent expenses' }).getByRole('button', { name: 'Search', exact: true })).toBeFocused();
});

test('"Add another like this" fills the quick add with the entry, dated today, and writes nothing by itself', async ({ page }) => {
  await onMoney(page);
  const payee = testName('copy');
  await page.getByLabel(/^Amount \(/).fill('81.25');
  await page.getByLabel('Payee').fill(payee);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel('Payee (optional)')).toHaveValue('', { timeout: 20_000 });

  await openSearch(page);
  await panel(page).getByLabel('Payee, note or category').fill(payee);
  await panel(page).getByRole('button', { name: new RegExp(payee) }).click();
  await page.getByRole('button', { name: 'Add another like this' }).click();

  await expect(page.getByLabel(/^Amount \(/)).toHaveValue('81.25');
  await expect(page.getByLabel(/^Amount \(/)).toBeFocused();
  await expect(page.getByLabel('Payee (optional)')).toHaveValue(payee);
  await expect(page.getByRole('button', { name: /^Today · you · shared$/ })).toBeVisible();
  await expect(panel(page).getByRole('status', { name: 'Results' })).toContainText('1 entry');
});

test('the search panel has no accessibility violations', async ({ page }) => {
  await onMoney(page);
  await openSearch(page);
  const found = await new AxeBuilder({ page }).include('section[aria-label="Search entries"]').analyze();
  expect(found.violations.map((each) => `${each.id}: ${each.nodes.length}`)).toEqual([]);
});

test('File them on the plan closes the search and shows the entries to file', async ({ page }) => {
  await onMoney(page);
  const file = page.getByRole('button', { name: 'File them' });
  test.skip((await file.count()) === 0, 'every entry in this period has a category');
  await openSearch(page);
  await file.click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Not filed yet' })).toBeVisible();
});
