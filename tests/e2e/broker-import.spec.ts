import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { testName } from './created.ts';
import { openHolding } from './holdings.ts';
import { freshCode } from './totp.ts';

/**
 * Import a broker's file (docs/build-plan.md step 7c; docs/decisions.md, "Broker files" and "The broker import boards"; the boards BrokerImportChoose to BrokerImportConfirm).
 *
 * The workbooks are written here with the library the app reads them with, with invented symbols named for the run (`e2e-…`), so nothing of a household's is in them and a run never meets an
 * earlier one's. This is the first run of `src/repo/brokerImport.ts` against the database. The run's teardown resets the test household, which clears what is imported here.
 *
 * The account the suite signs in as is an owner, so the contributor's case (no choice of whose holdings, and the policies refusing another's) is the policy suite's, not this one's.
 */

test.use({ actionTimeout: 20_000 });

type Cell = string | number | null;

async function workbook(sheets: readonly { readonly name: string; readonly rows: readonly (readonly Cell[])[] }[], filename: string) {
  const book = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const made = book.addWorksheet(sheet.name);
    for (const row of sheet.rows) made.addRow([...row]);
  }
  return { name: filename, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await book.xlsx.writeBuffer()) };
}

const blank = (count: number): Cell[][] => Array.from({ length: count }, () => []);

const EXIT_HEAD = ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Quantity', 'Buy Value', 'Sell Value', 'Profit', 'Period of Holding', 'Fair Market Value', 'Taxable Profit', 'Turnover', 'Brokerage'];
const exitRow = (symbol: string, entry: string, exit: string, quantity: number, buy: number, sell: number): Cell[] => [symbol, null, entry, exit, quantity, buy, sell, sell - buy, 100, 0, sell - buy, sell, 1];
const exitsFile = (filename: string, ...rows: Cell[][]) =>
  workbook([{ name: 'Tradewise Exits from 2026-04-01', rows: [...blank(10), ['Tradewise Exits from 2026-04-01 to 2026-11-19'], ['Long Term trades'], EXIT_HEAD, ...rows, []] }], filename);

const HOLD_HEAD = ['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Quantity Discrepant', 'Quantity Long Term', 'Quantity Pledged (Margin)', 'Quantity Pledged (Loan)', 'Average Price', 'Previous Closing Price', 'Unrealized P&L', 'Unrealized P&L Pct.'];
const holdingsFile = (filename: string, day: string, ...rows: Cell[][]) =>
  workbook([{ name: 'Equity', rows: [[`Equity Holdings Statement as on ${day}`], ...blank(3), HOLD_HEAD, ...rows] }], filename);
const holdingRow = (symbol: string, quantity: number, price: number): Cell[] => [symbol, null, 'Sector', quantity, 0, 0, 0, 0, price, price, 0, 0];

const TRADE_HEAD = ['Trade Date', 'Ticker', 'Side', 'Quantity', '($) Price', '($) Amount', '($) Commission', 'Status', 'Broker'];
const tradesFile = (filename: string, ...rows: Cell[][]) => workbook([{ name: 'Trades Report', rows: [['Trades Report'], [], [], [], [], [], TRADE_HEAD, ...rows] }], filename);

const US_HOLD_HEAD = ['Symbol', 'Name', 'Quantity', '($) Cost Price', '($) Invested Value'];
const usHoldingsFile = (filename: string, ...rows: Cell[][]) => workbook([{ name: 'Holdings Report', rows: [['As Of Date', '2026-11-19'], [], US_HOLD_HEAD, ...rows] }], filename);

const taxFile = (filename: string) => workbook([{ name: 'Equity and Non Equity', rows: [['Symbol', 'Quantity']] }, { name: 'F&O', rows: [] }], filename);
const unknownFile = (filename: string) => workbook([{ name: 'Sheet1', rows: [['Date', 'Narration', 'Debit', 'Credit']] }], filename);

async function open(page: Page) {
  await page.goto('/#/holdings');
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByTestId('open-broker-import').click();
  await expect(page.getByTestId('broker-step')).toHaveText('Zerodha or INDmoney · read on this device');
}

const choose = (page: Page, ...files: Awaited<ReturnType<typeof workbook>>[]) => page.getByTestId('broker-files').setInputFiles(files);
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });
const importButton = (page: Page) => page.getByRole('button', { name: 'Import', exact: true });
const codeField = (page: Page) => page.getByLabel('Code from your authenticator app');

/** Import, with the fresh code it asks for (docs/later.md): the field is on the last step, above the button. */
async function importNow(page: Page) {
  await codeField(page).fill(await freshCode());
  await importButton(page).click();
}

/** The preview of the files, opened from the choose step. */
async function toPreview(page: Page) {
  await expect(next(page)).toBeEnabled();
  await next(page).click();
  await expect(page.getByTestId('broker-step')).toHaveText('Check what it would write, then import');
}

test('a tax summary and a file that is not a broker’s are left out, and the one that reads goes ahead', async ({ page }) => {
  test.setTimeout(120_000);
  const symbol = testName('bi-left');
  await open(page);
  await choose(page, await exitsFile('tradewise.xlsx', exitRow(symbol, '2024-01-05', '2025-03-10', 10, 15000, 18000)), await taxFile('tax-pnl-2024-25.xlsx'), await unknownFile('bank-export.xlsx'));

  await expect(page.getByText('This is a tax summary. The app works out tax from your trades, so import the tradewise or trades file instead.')).toBeVisible();
  await expect(page.getByText('This is not a file I can read: it has none of the columns a Zerodha or INDmoney file has.')).toBeVisible();
  await expect(page.getByTestId('left-out')).toHaveText('2 files are left out. The other file goes ahead.');
  // A refused file says so in words as well as by its mark.
  await expect(page.getByRole('alert').first()).toContainText('Refused.');
  await expect(next(page)).toBeEnabled();
});

test('with every file refused there is nothing to go on to', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await choose(page, await taxFile('tax-pnl-2024-25.xlsx'));
  await expect(page.getByTestId('left-out')).toHaveText('Nothing here can be imported. Choose the tradewise exits or the trades file from the same broker.');
  // There is no Next: the way on is to choose other files.
  await expect(next(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose other files' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Refused.');
});

test('with nothing chosen there is no Next either', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await expect(next(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
});

test('a tradewise file is previewed, written once, and the same file again writes nothing', async ({ page }) => {
  test.setTimeout(240_000);
  const symbol = testName('bi-exit');
  const file = () => exitsFile('tradewise.xlsx', exitRow(symbol, '2024-01-05', '2025-03-10', 10, 15000, 18000));

  await open(page);
  await choose(page, await file());
  await toPreview(page);

  const stock = page.getByRole('region', { name: symbol });
  await expect(stock).toContainText('1 purchase · 1 sale');
  await expect(stock).toContainText('Bought 10 on 5 Jan 2024 for ₹15,000.00');
  await expect(stock).toContainText('Sold 10 on 10 Mar 2025 for ₹18,000.00');
  await expect(stock).toContainText('First in, first out takes this sale from the purchase of 5 Jan 2024, as Zerodha says.');
  // No gain figure anywhere in the preview, the broker's or the app's: no profit, no ₹3,000 (18,000 less 15,000), no gain arrow.
  await expect(page.getByTestId('broker-import')).not.toContainText(/profit|₹3,000|▲|▼/i);
  await expect(page.getByTestId('file-summary')).toHaveText('This file writes 1 purchase and 1 sale.');

  await next(page).click();
  await expect(page.getByTestId('confirm-sentence').first()).toHaveText('This writes 1 purchase and 1 sale.');
  await importNow(page);
  await expect(page.getByTestId('import-done')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('region', { name: 'What was written' })).toContainText('1 purchase and 1 sale written');

  // Done goes back to Holdings. (A stock sold out is not listed there, so what proves it was written is that the same file again finds it already in.)
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeVisible({ timeout: 20_000 });

  // The same file again: both rows are already in, nothing is written, and Import is not offered.
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByTestId('open-broker-import').click();
  await choose(page, await file());
  await toPreview(page);
  await expect(page.getByRole('region', { name: symbol })).toContainText('2 already in');
  await expect(page.getByTestId('file-summary')).toHaveText('This file writes nothing: 2 are already in.');
  await next(page).click();
  await expect(page.getByTestId('confirm-sentence').first()).toHaveText('This writes nothing: 2 are already in, so those are not written.');
  await expect(importButton(page)).toBeDisabled();
});

test('a stock whose sale first in, first out takes from another purchase is refused whole, and the other stock still goes in', async ({ page }) => {
  test.setTimeout(240_000);
  const refused = testName('bi-refused');
  const fine = testName('bi-fine');

  // The broker says the 10 sold on 10 Mar 2025 came from the purchase of 5 Jan 2024. But the stock was also bought on 1 Jun 2023, which first in, first out sells first.
  await open(page);
  await choose(
    page,
    await exitsFile(
      'tradewise.xlsx',
      exitRow(refused, '2024-01-05', '2025-03-10', 10, 15000, 18000),
      exitRow(refused, '2023-06-01', '2025-03-11', 10, 10000, 14000),
      exitRow(fine, '2024-01-05', '2025-03-10', 10, 15000, 18000),
    ),
  );
  await toPreview(page);

  const refusedPanel = page.getByRole('region', { name: refused });
  await expect(refusedPanel.getByRole('alert')).toContainText(
    `${refused}: Zerodha says the 10 sold on 10 Mar 2025 came from the purchase of 5 Jan 2024, but first in, first out against what you already hold takes it from 1 Jun 2023. Nothing for ${refused} will be written.`,
  );
  await expect(refusedPanel.getByRole('alert')).toContainText('Refused.');
  await expect(page.getByRole('region', { name: fine })).toContainText('Bought 10 on 5 Jan 2024');
  await expect(page.getByTestId('file-summary')).toHaveText('This file writes 1 purchase and 1 sale. 1 stock is refused.');

  await next(page).click();
  await expect(page.getByTestId('confirm-sentence').first()).toHaveText('This writes 1 purchase and 1 sale. 1 stock is refused, and nothing is written for it.');
  await importNow(page);
  await expect(page.getByTestId('import-done')).toBeVisible({ timeout: 60_000 });
  // The result says what did, in the past, and writes nothing for the refused stock.
  await expect(page.getByRole('alert')).toContainText(`Nothing for ${refused} was written.`);
  await expect(page.getByRole('region', { name: 'What was written' })).toContainText('1 stock refused');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeVisible({ timeout: 20_000 });
});

test('a holdings statement states quantities, shows the broker’s price in words only, and an older or repeated one is not written', async ({ page }) => {
  test.setTimeout(240_000);
  const symbol = testName('bi-hold');

  await open(page);
  await choose(page, await holdingsFile('holdings.xlsx', '2026-11-19', holdingRow(symbol, 40, 1520.5)));
  await toPreview(page);
  const row = page.getByRole('region', { name: 'Shares and ETFs' });
  await expect(row).toContainText('New');
  await expect(row).toContainText('States 40 shares held on 19 Nov 2026.');
  await expect(row).toContainText('Zerodha’s average price ₹1,520.50 on 19 Nov, as the broker states it.');
  await expect(row).toContainText('Not counted as cost');
  await expect(page.getByTestId('broker-import')).not.toContainText(/profit|unrealized|▲|▼/i);
  await next(page).click();
  await importNow(page);
  await expect(page.getByRole('region', { name: 'What was written' })).toContainText('1 quantity stated, as on 19 Nov 2026', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Done' }).click();

  // On the holding the price is said in words, as the broker's, and is not the cost: no purchase was written, so there is no cost to show beside it.
  await openHolding(page, symbol);
  await expect(page.getByTestId('stated-average-price')).toContainText('The broker’s average price ₹1,520.50 on 19 Nov, as the broker states it.');
  await expect(page.getByTestId('stated-average-price')).toContainText('Not counted as cost');

  // Back to the list for the next import.
  await page.goto('/#/holdings');

  // The same figure for the same day: already in.
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByTestId('open-broker-import').click();
  await choose(page, await holdingsFile('holdings.xlsx', '2026-11-19', holdingRow(symbol, 40, 1520.5)));
  await toPreview(page);
  await expect(page.getByRole('region', { name: 'Shares and ETFs' })).toContainText('Already in');
  await expect(page.getByTestId('file-summary')).toContainText('1 is already in, so it is not written.');
  await page.getByRole('button', { name: 'Back' }).click();

  // An earlier day: older than what is stated, so not written.
  await choose(page, await holdingsFile('holdings.xlsx', '2026-11-01', holdingRow(symbol, 35, 1500)));
  await toPreview(page);
  await expect(page.getByRole('region', { name: 'Shares and ETFs' })).toContainText('Older, not written');
  await expect(page.getByRole('region', { name: 'Shares and ETFs' })).toContainText('You already have 40 shares stated on 19 Nov, which is later. This 1 Nov figure is older, so it is not written.');

  // A later day replaces.
  await page.getByRole('button', { name: 'Back' }).click();
  await choose(page, await holdingsFile('holdings.xlsx', '2026-11-25', holdingRow(symbol, 42, 1530)));
  await toPreview(page);
  await expect(page.getByRole('region', { name: 'Shares and ETFs' })).toContainText('Replaces');
  await expect(page.getByRole('region', { name: 'Shares and ETFs' })).toContainText('Replaces the 40 stated on 19 Nov, an earlier statement.');
});

test('two holdings statements chosen together: the later figure is written and the earlier is listed as older, not lost, and the same file twice is already in', async ({ page }) => {
  test.setTimeout(240_000);
  const symbol = testName('bi-two');

  await open(page);
  await choose(page, await holdingsFile('october.xlsx', '2026-10-30', holdingRow(symbol, 30, 1400)), await holdingsFile('november.xlsx', '2026-11-19', holdingRow(symbol, 40, 1520.5)));
  await toPreview(page);
  const lines = page.getByRole('region', { name: 'Shares and ETFs' });
  await expect(lines).toContainText('Older, not written');
  await expect(lines).toContainText('Another file chosen with this one states 40 shares on 19 Nov, which is later. This 30 Oct figure is older, so it is not written.');
  await expect(lines).toContainText('States 40 shares held on 19 Nov 2026.');
  await expect(page.getByTestId('file-summary')).toHaveText('These two files state 2 quantities. 1 is older than what you have, so it is not written.');

  await page.getByRole('button', { name: 'Back' }).click();
  await choose(page, await holdingsFile('a.xlsx', '2026-11-19', holdingRow(symbol, 40, 1520.5)), await holdingsFile('b.xlsx', '2026-11-19', holdingRow(symbol, 40, 1520.5)));
  await toPreview(page);
  await expect(page.getByRole('region', { name: 'Shares and ETFs' })).toContainText('The same figure is in another file chosen with this one. Not written again.');
  await expect(page.getByTestId('file-summary')).toHaveText('These two files state 2 quantities. 1 is already in, so it is not written.');
});

test('INDmoney trades are written in dollars with the commission said apart, and a sale with no purchase is flagged to check', async ({ page }) => {
  test.setTimeout(240_000);
  const bought = testName('bi-usd');
  const sold = testName('bi-nobuy');

  await open(page);
  await choose(
    page,
    await tradesFile(
      'trades.xlsx',
      ['2025-03-03', bought, 'BUY', 0.4375, 486.4, 212.8, 0.25, 'FILLED', 'Broker'],
      ['2025-10-09', bought, 'SELL', 0.1, 521, 52.1, 0.25, 'FILLED', 'Broker'],
      ['2025-02-03', sold, 'SELL', 1, 226.65, 226.65, 0.25, 'FILLED', 'Broker'],
    ),
  );
  // Both tickers are new, so the share-or-ETF step comes first; neither file names them, so nothing is ticked.
  await next(page).click();
  await expect(page.getByTestId('broker-step')).toHaveText('Say which are ETFs');
  await toPreview(page);

  const stock = page.getByRole('region', { name: bought });
  await expect(stock).toContainText('Bought 0.4375 on 3 Mar 2025 for $213.05');
  await expect(stock).toContainText('$212.80, plus $0.25 commission');
  await expect(stock).toContainText('Sold 0.1 on 9 Oct 2025 for $51.85');
  await expect(stock).toContainText('$52.10, less $0.25 commission. First in, first out takes this sale from the purchase of 3 Mar 2025.');
  const flagged = page.getByRole('region', { name: sold });
  await expect(flagged).toContainText(`Check: ${sold}: 1 sold on 3 Feb 2025 has no purchase on record to come from, so its gain cannot be worked out until the purchase is added.`);
  await expect(page.getByText('Tax on US trades is not worked out yet')).toBeVisible();

  await next(page).click();
  await expect(page.getByTestId('confirm-sentence')).toHaveCount(2);
  await expect(page.getByTestId('confirm-sentence').nth(1)).toHaveText(`1 stock is written with a note to check: ${sold}.`);
  await importNow(page);
  await expect(page.getByTestId('import-done')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('region', { name: 'To check' })).toContainText(`Check: ${sold}: 1 sold on 3 Feb 2025 has no purchase on record`);
  await expect(page.getByRole('region', { name: 'What was written' })).toContainText('1 purchase and 2 sales written');
});

test('IV-I10 — new US tickers are asked about, one is ticked by INDmoney’s own word, and each purchase is its own lot', async ({ page }) => {
  test.setTimeout(240_000);
  const fund = testName('bi-etf');
  const share = testName('bi-share');
  const files = async () => [
    await usHoldingsFile('holdings.xlsx', [fund, `${fund} Index ETF`, '0.290149588', 100, 29.01], [share, `${share} Corp`, 1, 100, 100]),
    await tradesFile('trades.xlsx', ['2026-11-03', fund, 'BUY', 0.07, 500, 35, 0, 'FILLED', 'Broker'], ['2026-11-03', fund, 'BUY', 0.07, 500, 35, 0, 'FILLED', 'Broker']),
  ];

  await open(page);
  await choose(page, ...(await files()));
  await next(page).click();
  await expect(page.getByTestId('broker-step')).toHaveText('Say which are ETFs');
  await expect(page.getByRole('checkbox', { name: new RegExp(fund) })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: new RegExp(share) })).not.toBeChecked();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await next(page).click();

  await expect(page.getByRole('region', { name: fund }).first()).toContainText('ETF · 2 purchases');
  await expect(page.getByText('The file says 0.290149588; kept to 8 places.')).toBeVisible();
  await next(page).click();
  await importNow(page);
  await expect(page.getByRole('region', { name: 'What was written' })).toContainText('2 purchases written', { timeout: 60_000 });

  // The same files again: nothing is asked, since both are recorded now, and nothing is written twice.
  await open(page);
  await choose(page, ...(await files()));
  await toPreview(page);
  await expect(page.getByRole('region', { name: fund }).first()).toContainText('2 already in');
});

test('Import asks for a fresh authenticator code: not offered without six digits, a wrong code writes nothing, and the right one imports', async ({ page }) => {
  test.setTimeout(240_000);
  const symbol = testName('bi-code');
  await open(page);
  await choose(page, await exitsFile('tradewise.xlsx', exitRow(symbol, '2024-01-05', '2025-03-10', 10, 15000, 18000)));
  await toPreview(page);
  await next(page).click();

  // The field is on the last step, under the summary and above Import, with the statement import's wording.
  await expect(codeField(page)).toBeVisible();
  await expect(page.getByText('An import writes to the household’s record, so it asks for a fresh code first.')).toBeVisible();
  await expect(importButton(page)).toBeDisabled();
  await codeField(page).fill('12345');
  await expect(importButton(page)).toBeDisabled();

  // Six digits that are not the code: refused with the server's words, and nothing is written.
  await codeField(page).fill('000000');
  await expect(importButton(page)).toBeEnabled();
  await importButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByTestId('import-done')).toHaveCount(0);
  await expect(page.getByTestId('broker-step')).toHaveText('Check, then import');

  await importNow(page);
  await expect(page.getByTestId('import-done')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('region', { name: 'What was written' })).toContainText('1 purchase and 1 sale written');
});
test('the page does not scroll sideways at this width, and has no accessibility violations on its steps', async ({ page }) => {
  test.setTimeout(240_000);
  const symbol = testName('bi-a11y');
  await open(page);
  await choose(page, await exitsFile('tradewise.xlsx', exitRow(symbol, '2017-11-15', '2024-07-18', 20, 6624, 17448)), await taxFile('tax-pnl.xlsx'));

  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const clean = async () => {
    const result = await new AxeBuilder({ page }).include('[data-testid="broker-import"]').analyze();
    expect(result.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  };
  expect(await wide()).toBeLessThanOrEqual(0);
  await clean();
  await toPreview(page);
  await expect(page.getByRole('region', { name: symbol })).toContainText('Check: bought before 1 Feb 2018.');
  expect(await wide()).toBeLessThanOrEqual(0);
  await clean();
  await next(page).click();
  expect(await wide()).toBeLessThanOrEqual(0);
  await clean();
});

test('at 200% text nothing is cut off and the page does not scroll sideways', async ({ page }) => {
  test.setTimeout(240_000);
  const refusedSymbol = testName('bi-big');
  await open(page);
  await choose(
    page,
    await exitsFile('tradewise.xlsx', exitRow(refusedSymbol, '2017-11-15', '2024-07-18', 20, 6624, 17448)),
    await taxFile('tax-pnl.xlsx'),
    await usHoldingsFile('holdings.xlsx', [testName('bi-big-etf'), 'A Sample Index ETF With A Long Name', 1, 100, 100]),
  );
  // The share-or-ETF step is on the way, and is measured too.
  await next(page).click();
  await expect(page.getByTestId('broker-step')).toHaveText('Say which are ETFs');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await toPreview(page);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(600);
  const report = await page.evaluate(() => {
    const cut: string[] = [];
    for (const el of document.body.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.overflowY !== 'hidden' && style.overflowY !== 'clip') continue;
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || el instanceof SVGElement) continue;
      if (el.scrollHeight > el.clientHeight + 1 && (el.textContent ?? '').trim() !== '') cut.push(el.tagName.toLowerCase());
    }
    return { wide: document.documentElement.scrollWidth - window.innerWidth, cut };
  });
  expect(report.wide).toBeLessThanOrEqual(0);
  expect(report.cut).toEqual([]);
});

test.describe('@screens', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`the steps, ${scheme}`, async ({ page }, info) => {
      test.setTimeout(240_000);
      await page.emulateMedia({ colorScheme: scheme });
      const dir = `screenshots/${scheme}/${info.project.name}`;
      mkdirSync(dir, { recursive: true });
      const shot = (name: string) => page.screenshot({ path: `${dir}/broker-import-${name}.png`, fullPage: true });
      const a = testName('bi-shot-a');
      const b = testName('bi-shot-b');
      await open(page);
      await shot('1-choose-empty');
      await choose(page, await exitsFile('tradewise-exits.xlsx', exitRow(a, '2024-01-05', '2025-03-10', 10, 15000, 18000), exitRow(b, '2017-11-15', '2024-07-18', 20, 6624, 17448)), await taxFile('tax-pnl-2024-25.xlsx'), await unknownFile('bank-export.xlsx'));
      await expect(page.getByTestId('left-out')).toBeVisible();
      await shot('2-choose-files');
      await toPreview(page);
      await shot('3-preview');
      await next(page).click();
      await shot('4-confirm');
      await importNow(page);
      await expect(page.getByTestId('import-done')).toBeVisible({ timeout: 60_000 });
      await shot('5-result');

      // The share-or-ETF step and a preview that names an ETF (board BrokerImportShareOrEtf); nothing is imported.
      const fund = testName('bi-shot-etf');
      await open(page);
      await choose(
        page,
        await usHoldingsFile('holdings.xlsx', [fund, `${fund} Index ETF`, '0.290149588', 100, 29.01]),
        await tradesFile('trades.xlsx', ['2026-11-03', fund, 'BUY', 0.07, 500, 35, 0, 'FILLED', 'Broker'], ['2026-11-03', fund, 'BUY', 0.07, 500, 35, 0, 'FILLED', 'Broker']),
      );
      await next(page).click();
      await expect(page.getByTestId('broker-step')).toHaveText('Say which are ETFs');
      await shot('6-share-or-etf');
      await toPreview(page);
      await shot('7-etf-preview');
    });
  }
});
