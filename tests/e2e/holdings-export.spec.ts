import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { freshCode } from './totp.ts';

/**
 * Export my investments (docs/design/investments.md, part A; board HoldingsExport). The real database is read and the export is recorded there; the run's
 * teardown resets the test household. The builder's figures are unit tested, and who may record is the policy suite's.
 */

test.use({ actionTimeout: 20_000 });

async function openExport(page: Page) {
  await page.goto('/#/holdings');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check what goes in the file' })).toBeVisible({ timeout: 30_000 });
}

/** The signed-in role as the screens read it. The policies are unchanged: this is what a contributor is offered, not what one may read. */
async function asContributor(page: Page) {
  await page.route('**/rest/v1/membership*', async (route) => {
    const response = await route.fetch();
    const body: unknown = await response.json();
    const change = (row: Record<string, unknown>) => ('role' in row ? { ...row, role: 'contributor' } : row);
    await route.fulfill({ response, json: Array.isArray(body) ? body.map(change) : change(body as Record<string, unknown>) });
  });
}

test('IV-I6 — the preview, a fresh code, the file and the line in the activity log', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  await openExport(page);
  await expect(page.getByRole('region', { name: /^In the file · \d+/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Also said in the file' })).toContainText('No AMFI code or exchange');
  await expect(page.getByRole('region', { name: 'Left out' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('export-preview.png'), fullPage: true });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm it is you' })).toBeVisible();

  // A wrong code saves nothing.
  await page.getByLabel('Code from your authenticator app').fill('000000');
  await page.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByTestId('holdings-saved')).toHaveCount(0);

  await page.getByLabel('Code from your authenticator app').fill(await freshCode());
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^famfinast-holdings-\d{4}-\d{2}-\d{2}\.json$/);
  const path = testInfo.outputPath('holdings.json');
  await download.saveAs(path);
  const text = readFileSync(path, 'utf8');
  const file = JSON.parse(text) as { format: string; version: number; holdings: { kind: string }[]; left_out: unknown[] };
  expect(file.format).toBe('famfinast-holdings');
  expect(file.version).toBe(1);
  for (const holding of file.holdings) expect(['stock', 'mutual_fund', 'etf']).toContain(holding.kind);
  expect(text).not.toMatch(/member_id|household|folio|broker|note/i);
  await expect(page.getByTestId('holdings-saved')).toContainText(download.suggestedFilename());

  await page.goto('/#/profile');
  await expect(page.getByText('Exported your investments').first()).toBeVisible({ timeout: 30_000 });
});

test('IV-I6 — if the export cannot be recorded there is no file', async ({ page }) => {
  await page.route('**/rest/v1/rpc/record_holdings_export', (route) => route.fulfill({ status: 500, json: { message: 'no' } }));
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  await openExport(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Code from your authenticator app').fill(await freshCode());
  await page.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByRole('alert')).toContainText('no file was made');
  expect(downloaded).toBe(false);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check what goes in the file' })).toBeVisible();
});

test('IV-I8 — a contributor can download this file and is offered no other', async ({ page }) => {
  test.setTimeout(150_000); // a fresh code can take half a minute to come round
  await asContributor(page);
  await openExport(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Code from your authenticator app').fill(await freshCode());
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toContain('famfinast-holdings-');

  await page.goto('/#/settings');
  await expect(page.getByText('Tax year starts')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /Download a complete backup/ })).toHaveCount(0);
  await page.goto('/#/reports');
  await expect(page.getByRole('button', { name: /Download (a report|the template)/ })).toHaveCount(0);
  // A membership read still on its way when the test ends is not a failure.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('with nothing of one’s own, it says so and offers no download', async ({ page }) => {
  await page.route('**/rest/v1/holding?*', (route) => route.fulfill({ json: [] }));
  await page.goto('/#/holdings?export=holdings');
  await expect(page.getByText('You have no shares, funds or ETFs recorded as yours.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Next' })).toHaveCount(0);
});
