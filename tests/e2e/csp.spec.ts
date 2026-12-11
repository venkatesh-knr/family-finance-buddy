import { test, expect, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';

/**
 * No third-party request on launch, and a page that obeys its own Content-Security-Policy (docs/design/trust-and-security.md; docs/decisions.md, 11 December 2026).
 *
 * Two things are checked, in a real browser. First, whatever the page does, every request goes to the site itself or to the Supabase project: no font host, no tag manager, no
 * stranger. Second, the policy the built page carries is not broken by anything it does: a PDF read by pdf.js (the statement and the eCAS import, which run its worker), a workbook
 * read by exceljs (the broker import), the fonts, the images.
 *
 * The second needs a policy to obey, and the dev server does not carry one (Vite's own client needs the inline scripting it forbids; src/lib/csp.ts). So it is meant for the built page:
 * `VITE_BASE=/ npx vite build --outDir <dir>`, `npx vite preview --outDir <dir> --port <port>`, then `E2E_BASE_URL=http://localhost:<port> npx playwright test tests/e2e/csp.spec.ts`.
 * Against the dev server it skips itself and says why.
 */

test.use({ actionTimeout: 20_000 });

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

/** A one-page PDF with a line of text and no cross-reference table, which pdf.js rebuilds by scanning. Enough to make it start its worker and read a page. */
function tinyPdf(): { readonly name: string; readonly mimeType: string; readonly buffer: Buffer } {
  const body = [
    '%PDF-1.4',
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj',
    '4 0 obj<</Length 44>>stream',
    'BT /F1 12 Tf 20 100 Td (A line of text.) Tj ET',
    'endstream endobj',
    '5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj',
    'trailer<</Root 1 0 R/Size 6>>',
    '%%EOF',
  ].join('\n');
  return { name: 'plain.pdf', mimeType: 'application/pdf', buffer: Buffer.from(body, 'latin1') };
}

async function tinyWorkbook(): Promise<{ readonly name: string; readonly mimeType: string; readonly buffer: Buffer }> {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Sheet1').addRow(['Date', 'Narration', 'Debit', 'Credit']);
  return { name: 'bank-export.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await book.xlsx.writeBuffer()) };
}

/** Every request the page makes, and every policy violation it reports, from the first byte. */
async function watch(page: Page) {
  const hosts = new Set<string>();
  const messages: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    // data: and blob: are the page's own; about:blank is the browser's.
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'ws:' || url.protocol === 'wss:') hosts.add(url.host);
  });
  page.on('console', (message) => {
    const text = message.text();
    if (/content security policy|refused to (load|connect|create|execute|apply)/i.test(text)) messages.push(text);
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations?.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  return {
    hosts,
    violations: async (): Promise<string[]> => [...messages, ...(await page.evaluate(() => window.__cspViolations ?? []))],
  };
}

/** Whether the page under test carries a policy: only the built page does. */
const hasPolicy = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]') !== null);

test('opening the app and its screens makes a request to no one but the site itself and Supabase', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const seen = await watch(page);
  for (const route of ['/#/', '/#/holdings', '/#/money', '/#/expenses', '/#/fire', '/#/tax']) {
    await page.goto(route);
    await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
  }
  // The typefaces are ours: loaded, and from here.
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return ['500 1em Newsreader', '400 1em "Public Sans"', '600 1em "Public Sans"', '400 1em "IBM Plex Mono"'].map((face) => [face, document.fonts.check(face)]);
  });
  for (const [face, ok] of loaded) expect(ok, String(face)).toBe(true);

  const own = new URL(baseURL ?? 'http://localhost').host;
  const strangers = [...seen.hosts].filter((host) => host !== own && !host.endsWith('.supabase.co'));
  expect(strangers).toEqual([]);
  expect(seen.hosts.has('fonts.googleapis.com')).toBe(false);
  expect(seen.hosts.has('fonts.gstatic.com')).toBe(false);
});

test('the built page obeys its own policy: a PDF through pdf.js, a workbook through exceljs, and the screens, with no violation', async ({ page }) => {
  test.setTimeout(240_000);
  const seen = await watch(page);
  await page.goto('/#/money');
  test.skip(!(await hasPolicy(page)), 'The page has no Content-Security-Policy: this is the dev server. Run it against the built page (see the top of this file).');

  // A PDF in the statement import: pdf.js starts its worker from the page's own bundle and reads the page. It is not a statement, and says so.
  const button = page.getByRole('button', { name: 'Import a statement' });
  await expect(button).toBeVisible({ timeout: 20_000 });
  await button.click();
  await page.setInputFiles('#statement-file', tinyPdf());
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 });

  // A PDF in the eCAS import, which opens the file with a password through the same reader.
  await page.goto('/#/holdings');
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('input[type="file"][accept="application/pdf,.pdf"]').setInputFiles(tinyPdf());
  await page.waitForTimeout(1500);

  // A workbook in the broker import: exceljs reads it on the device. It is not a broker's, and says so.
  await page.getByTestId('open-broker-import').click();
  await page.getByTestId('broker-files').setInputFiles(await tinyWorkbook());
  await expect(page.getByTestId('left-out')).toBeVisible({ timeout: 30_000 });

  expect(await seen.violations()).toEqual([]);
});
