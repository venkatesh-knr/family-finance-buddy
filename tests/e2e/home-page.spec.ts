import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';

/**
 * The public home page (docs/design/home-page.md). Signed out, so no saved sign-in, and it writes nothing.
 * The policy itself is only on the built page: run this against `vite preview` as csp.spec.ts describes to check HP-I8.
 */

test.use({ storageState: { cookies: [], origins: [] } });

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Your family’s money, in one private place' });

test('HP-I1, HP-I6, HP-I7: an empty address shows the home page, which asks no other host and stores nothing', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && (url.host !== new URL(baseURL ?? '').host || url.pathname.includes('/rest/'))) elsewhere.push(url.href);
  });
  await page.goto('/');
  await expect(heading(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(elsewhere).toEqual([]);
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('HP-I2: an app address shows Sign in, and #/join the invite form', async ({ page }) => {
  await page.goto('/#/money');
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await page.goto('/#/join');
  await expect(page.getByLabel('Invite code', { exact: true })).toBeVisible();
});

test('the two ways on work, and Back returns', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'I have an invite' }).first().click();
  await expect(page.getByLabel('Invite code', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(heading(page)).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).last().click();
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the home page' }).click();
  await expect(heading(page)).toBeVisible();
});

test('HP-I9, HP-I10: nothing offers an account, and every link on the page goes somewhere', async ({ page }) => {
  await page.goto('/');
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText(/create (an )?account|sign up/i)).toHaveCount(0);
  const targets = await page.locator('.hp a').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
  const sections = await page.locator('.hp [id^="hp-"]').evaluateAll((found) => found.map((el) => el.id.slice(3)));
  for (const href of targets) {
    const section = /^#\/home\?section=(\w+)$/.exec(href)?.[1];
    if (section !== undefined) expect(sections).toContain(section);
    else expect(['#/home', '#/sign-in', '#/join']).toContain(href);
  }
});

test('a section address arrives at its section', async ({ page }) => {
  await page.goto('/#/home?section=pricing');
  await expect(page.getByRole('heading', { name: 'One price for the whole household' })).toBeInViewport();
});

test('HP-I13: by keyboard, a section link puts focus in its section and the phone menu opens into its links', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu' });
  await menu.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Features' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.press('Enter');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Pricing' }).press('Enter');
  await expect(page.locator('#hp-pricing')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Monthly' })).toBeFocused();
});

test('a person who is not shown a figure does not have it in the page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('group', { name: 'Family member' }).getByRole('button', { name: /Asha/ }).click();
  const gift = page.getByRole('listitem').filter({ hasText: 'Gift for Arjun' });
  await expect(gift).toContainText('Not shown to Asha');
  await expect(gift).not.toContainText('6,500');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`HP-I13: from 360px wide, in ${scheme}, with no sideways scroll and no accessibility fault`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await expect(heading(page)).toBeVisible();
    const wider = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await wider()).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(', ')}`)).toEqual([]);
    // Text at twice the size still fits: the browser's own text size, and each element's right edge, since the page clips what overflows it.
    const browser = await page.context().newCDPSession(page);
    await browser.send('Page.enable');
    await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
    await page.reload();
    await expect(heading(page)).toBeVisible();
    const out = await page.evaluate(() =>
      [...document.querySelectorAll('.hp :is(h1, h2, h3, p, a, button, summary, li, b, .hp-price)')]
        // The decorative phone and drawings, and the closed menu, are not text a reader can lose.
        .filter((el) => el.closest('[aria-hidden="true"]') === null && el.getClientRects().length > 0)
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
        .map((el) => `${el.tagName} ${(el.textContent ?? '').slice(0, 40)}`),
    );
    expect(out).toEqual([]);
  });
}
