import { test, expect } from '@playwright/test';
import { goTo } from './holdings.ts';

/**
 * famfinast's logo (docs/brand/README.md, docs/decisions.md of 5 December 2026), where a person meets it: the header, which names the app and goes
 * to the Overview, and the sign-in screen. Read-only.
 */

test('the page is titled famfinast', async ({ page }) => {
  await goTo(page, 'overview');
  await expect(page).toHaveTitle('famfinast');
});

test('the header’s logo is named famfinast, draws the mark and links to the Overview', async ({ page }) => {
  await goTo(page, 'money');
  const logo = page.getByRole('banner').getByRole('link', { name: 'famfinast' });
  await expect(logo).toBeVisible({ timeout: 30_000 });
  await expect(logo).toHaveAttribute('href', '#/overview');
  // One pair of images is shown, whichever theme it is, and every image is a drawing: the link is what is named.
  await expect(logo.locator('img:visible').first()).toBeVisible();
  for (const image of await logo.locator('img').all()) await expect(image).toHaveAttribute('alt', '');
  // The divider between the mark and the name is a drawing too: hidden from the accessible name, 1.5px wide, about 24px tall, centred on the header's controls.
  const divider = logo.locator('.app-logo-divider:visible');
  await expect(divider).toHaveCount(1);
  expect(await divider.evaluate((el) => el.parentElement?.getAttribute('aria-hidden'))).toBe('true');
  const box = await divider.boundingBox();
  expect(box?.width).toBeCloseTo(1.5, 1);
  expect(box?.height).toBeGreaterThan(20);
  expect(box?.height).toBeLessThan(28);
  await logo.click();
  await expect(page).toHaveURL(/#\/overview$/);
});

test('the header’s logo keeps the header on one line at the usual size and gives way to the mark alone at doubled text', async ({ page }) => {
  await goTo(page, 'overview');
  const logo = page.getByRole('banner').getByRole('link', { name: 'famfinast' });
  await expect(logo).toBeVisible({ timeout: 30_000 });
  const word = logo.locator('img.app-logo-word:visible');
  const width = page.viewportSize()?.width ?? 0;
  test.skip(width > 700, 'the doubled-text case is a phone’s');
  await expect(word).toHaveCount(1);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(word).toHaveCount(0);
  await expect(logo.locator('.app-logo-divider:visible')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the sign-in screen shows the mark large with the name below it, and says famfinast', async ({ page }) => {
    await page.goto('/#/sign-in');
    const heading = page.getByRole('heading', { name: 'famfinast' });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    const mark = heading.locator('img.signin-logo-mark:visible');
    const word = heading.locator('img.signin-logo-word:visible');
    await expect(mark).toHaveCount(1);
    await expect(word).toHaveCount(1);
    const [m, w] = [await mark.boundingBox(), await word.boundingBox()];
    expect(m !== null && w !== null && w.y >= m.y + m.height - 1).toBe(true);
    await expect(page.getByText('Family Finance Buddy')).toHaveCount(0);
  });
});
