import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { chooseHousehold, resetHousehold, testHouseholdName, testName } from './created.ts';
import { choose } from './fields.ts';

/**
 * Calendar: what falls due, and when (docs/design/calendar.md; docs/design/vibrant-canvas.html, Calendar to CalendarLargeText).
 *
 * It writes to the suite's demo household, which is reset after every run: a policy whose renewal date has passed (so it is Overdue), a policy
 * that renews beyond the first three months (so Show more has something behind it), and a recurring rule due in a few days. The household's seed
 * adds its own dated records, so nothing here counts rows it did not make.
 *
 * The agenda's grouping, its sentences and the six invariants are held by the unit tests (`calendar.test.ts`, `calendarView.test.ts`); this
 * proves what only a browser can: that a person reaches it, that a row opens its record, that the filter and the switch work, that privacy
 * mode removes every amount from the page, and that it wraps at 375px and 200% text.
 */

test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: 'serial' });

/** A day in India, `offset` days from today. */
function istDay(offset: number): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

/** A day within this week that a rule can fall on: a rule's day of the month is 1 to 28. */
function ruleDay(): { offset: number; day: string } {
  for (let offset = 2; offset <= 6; offset += 1) {
    const day = istDay(offset);
    if (Number(day.slice(8)) <= 28) return { offset, day };
  }
  throw new Error('no day in the next week is on the 1st to the 28th, which cannot be');
}

// A long name, so that at 200% text it has to wrap and cannot be cut.
const OVERDUE = testName('calendar-policy-whose-name-is-long-enough-to-wrap-at-two-hundred-percent');
const LATER = testName('calendar-later-policy');
const RULE = testName('calendar-rule');

async function openCalendar(page: Page) {
  await page.goto('/#/calendar');
  await expect(page.getByTestId('calendar')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
}

async function addPolicy(page: Page, name: string, renewsOn: string) {
  await page.goto('about:blank');
  await page.goto('/#/insurance');
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Add a policy' }).click();
  const form = page.locator('form', { hasText: 'Add a policy' });
  await form.getByLabel('Name', { exact: true }).fill(name);
  await form.getByLabel(/^Premium \(/).fill('18400');
  await form.getByText('More details').click();
  await form.getByLabel('Renews on').fill(renewsOn);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('li.policy-item').filter({ hasText: name })).toBeVisible({ timeout: 20_000 });
}

/** A row on the agenda, by the record's name. */
const rowOf = (page: Page, name: string) => page.getByTestId('calendar').getByRole('link').filter({ hasText: name });

test('the records the test needs are added', async ({ page }) => {
  test.setTimeout(240_000);
  await addPolicy(page, OVERDUE, istDay(-3));
  await addPolicy(page, LATER, istDay(130));

  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Recurring' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const form = page.getByRole('form', { name: 'Add a recurring entry' });
  await form.getByLabel('What recurs').fill(RULE);
  await form.getByLabel('Amount (INR)').fill('1199');
  await form.getByLabel('First falls due').fill(ruleDay().day);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: RULE }).first()).toBeVisible({ timeout: 20_000 });
});

test('Calendar is a row on More, and opens the agenda with its name and what it is for', async ({ page }) => {
  await page.goto('/#more');
  const more = page.getByRole('navigation', { name: 'More' });
  await expect(more).toBeVisible({ timeout: 20_000 });
  await more.getByRole('link', { name: /^Calendar/ }).click();
  await expect(page).toHaveURL((url) => /calendar/.test(url.hash));
  await expect(page.getByTestId('calendar')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
  await expect(page.getByText('What falls due, soonest first').locator('visible=true').first()).toBeVisible();
  await expect(page.getByTestId('calendar')).toContainText(/Today is \w+day \d{1,2} \w+/);
  // The six chips, All pressed to begin with.
  const chips = page.getByRole('group', { name: 'Show' }).getByRole('button');
  await expect(chips).toHaveText(['All', 'Matures', 'Coupons', 'Renewals', 'Payments due', 'Money expected']);
  await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
});

test('a renewal date that has passed is under Overdue, saying Check: and how long ago, and the row opens the policy', async ({ page }) => {
  await openCalendar(page);
  const overdue = page.getByRole('region', { name: 'Overdue' });
  await expect(overdue).toBeVisible({ timeout: 20_000 });
  const row = overdue.getByRole('link').filter({ hasText: OVERDUE });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Renews');
  await expect(row).toContainText('₹18,400.00');
  await expect(row).toContainText(/Check: 3 days ago/);
  // The brass ring is the notice mark: a shape and a word, never colour alone.
  await expect(row.locator('.notice-mark')).toHaveText('!');
  const box = await row.boundingBox();
  expect(box?.height ?? 0, 'a row is at least 44px tall').toBeGreaterThanOrEqual(44);
  await row.click();
  await expect(page).toHaveURL((url) => /insurance/.test(url.hash));
});

test('a recurring payment due in a few days is under This week, with a day panel titled by its weekday and its date', async ({ page }) => {
  await openCalendar(page);
  const week = page.getByRole('region', { name: /^This week/ });
  await expect(week).toBeVisible({ timeout: 20_000 });
  const row = week.getByRole('link').filter({ hasText: RULE });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Payment due');
  await expect(row).toContainText('₹1,199.00');
  await expect(row).toContainText(`in ${String(ruleDay().offset)} days`);
  // Its day panel is a region named for the day: "Thursday 19 Nov". A day has no total.
  const panel = week.getByRole('region').filter({ hasText: RULE });
  await expect(panel).toHaveAccessibleName(/^[A-Z][a-z]+day \d{1,2} [A-Za-z]+$/);
  await expect(panel).not.toContainText(/total/i);
});

test('the filter keeps one kind, says how many events it hides, and All brings them back', async ({ page }) => {
  await openCalendar(page);
  const chips = page.getByRole('group', { name: 'Show' });
  await chips.getByRole('button', { name: 'Payments due' }).click();
  await expect(chips.getByRole('button', { name: 'Payments due' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: /^Showing payments due only\./ })).toContainText(/\d+ other events? (is|are) hidden by this filter\./);
  // A monthly rule has an event in each month of the window.
  await expect(rowOf(page, RULE).first()).toBeVisible();
  await expect(rowOf(page, OVERDUE)).toHaveCount(0);
  const kinds = await page.getByTestId('calendar').locator('.cal-kind').allTextContents();
  expect(kinds.length).toBeGreaterThan(0);
  expect(new Set(kinds)).toEqual(new Set(['Payment due']));

  await chips.getByRole('button', { name: 'All' }).click();
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(rowOf(page, OVERDUE)).toBeVisible();
});

test('Mine and Household is the switch the other screens share, and Household has at least what Mine has', async ({ page }) => {
  await openCalendar(page);
  const sw = page.getByRole('group', { name: 'Whose events' });
  // A household of one member has no switch, and the demo household has more.
  await expect(sw).toBeVisible();
  await expect(sw.getByRole('button', { name: 'Mine' })).toHaveAttribute('aria-pressed', 'true');
  const mine = await page.getByTestId('calendar').getByRole('link').count();
  await sw.getByRole('button', { name: 'Household' }).click();
  await expect(sw.getByRole('button', { name: 'Household' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.getByTestId('calendar').getByRole('link').count()).toBeGreaterThanOrEqual(mine);
  await sw.getByRole('button', { name: 'Mine' }).click();
});

test('Show more reaches what is later than the first three months, and says which months it adds', async ({ page }) => {
  await openCalendar(page);
  await expect(rowOf(page, LATER)).toHaveCount(0);
  const more = page.getByRole('button', { name: /^Show more: / });
  await expect(more).toHaveText(/^Show more: [A-Z][a-z]+ to [A-Z][a-z]+$/);
  await more.click();
  await expect(rowOf(page, LATER)).toBeVisible({ timeout: 20_000 });
  await expect(rowOf(page, LATER)).toContainText('Renews');
});

test('privacy mode removes every amount from the page, and shows none a person could read', async ({ page }) => {
  await openCalendar(page);
  const hide = page.getByRole('button', { name: 'Amounts shown. Hide them.' }).locator('visible=true').first();
  await hide.click();
  const calendar = page.getByTestId('calendar');
  await expect(rowOf(page, OVERDUE)).toBeVisible();
  const amounts = await calendar.locator('.cal-amount').allTextContents();
  expect(amounts.length).toBeGreaterThan(0);
  for (const amount of amounts) expect(amount).toMatch(/^[₹$]•{5}$/);
  // No figure in the text of the screen at all.
  await expect(calendar).not.toContainText(/[₹$]\s?\d/);
  await expect(calendar).not.toContainText('18,400');
  // Put back, so a later spec on this page's storage finds it as it was.
  await page.getByRole('button', { name: 'Amounts hidden. Show them.' }).locator('visible=true').first().click();
});

/** The Overview's Coming up (docs/design/calendar.md section 9, question 1). */
async function openOverview(page: Page) {
  await page.goto('/#/overview');
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible({ timeout: 20_000 });
}

test('the Overview has Coming up above Needs attention: at most five rows, overdue first, the same rows as the agenda', async ({ page }) => {
  await openOverview(page);
  const panel = page.getByRole('region', { name: 'Coming up' });
  const rows = panel.getByRole('link').filter({ has: page.locator('.cal-text') });
  expect(await rows.count()).toBeGreaterThan(0);
  expect(await rows.count()).toBeLessThanOrEqual(5);
  // Overdue first: a renewal that has passed is the first row (the other project's policy may be before this one's), with Check: and how long ago.
  // Every row that says Check: comes before every row that does not, and this one's policy says how long ago.
  const texts = await rows.allTextContents();
  const firstOnTime = texts.findIndex((text) => !text.includes('Check:'));
  if (firstOnTime !== -1) expect(texts.slice(firstOnTime).some((text) => text.includes('Check:')), 'an overdue row after one that is not').toBe(false);
  await expect(rows.filter({ hasText: OVERDUE })).toHaveCount(1);
  await expect(rows.filter({ hasText: OVERDUE })).toContainText(/Check: 3 days ago/);
  // Above Needs attention on the page.
  const order = await page.evaluate(() => {
    const coming = document.querySelector('section[aria-label="Coming up"]');
    const needs = [...document.querySelectorAll('h2')].find((h) => h.textContent === 'Needs attention');
    return coming !== null && needs !== undefined && Boolean(coming.compareDocumentPosition(needs) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order, 'Coming up comes before Needs attention').toBe(true);
});

test('See all opens the Calendar, and a row opens its record', async ({ page }) => {
  await openOverview(page);
  await page.getByRole('region', { name: 'Coming up' }).getByRole('link', { name: /^See all/ }).click();
  await expect(page).toHaveURL((url) => /calendar/.test(url.hash));
  await expect(page.getByTestId('calendar')).toBeVisible({ timeout: 20_000 });
  await openOverview(page);
  await page.getByRole('region', { name: 'Coming up' }).getByRole('link').filter({ hasText: OVERDUE }).click();
  await expect(page).toHaveURL((url) => /insurance/.test(url.hash));
});

test('privacy mode removes the amounts from Coming up as it does from the agenda', async ({ page }) => {
  await openOverview(page);
  await page.getByRole('button', { name: 'Amounts shown. Hide them.' }).locator('visible=true').first().click();
  const panel = page.getByRole('region', { name: 'Coming up' });
  const amounts = await panel.locator('.cal-amount').allTextContents();
  expect(amounts.length).toBeGreaterThan(0);
  for (const amount of amounts) expect(amount).toMatch(/^[₹$]•{5}$/);
  await expect(panel).not.toContainText(/[₹$]\s?\d/);
  await page.getByRole('button', { name: 'Amounts hidden. Show them.' }).locator('visible=true').first().click();
});

test.describe('at 375px and 200% text', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('a long name, an amount in full and "Check: 3 days ago" wrap: the page does not scroll sideways and no row is cut', async ({ page }) => {
    await openCalendar(page);
    await expect(rowOf(page, OVERDUE)).toBeVisible({ timeout: 20_000 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await page.waitForTimeout(600);

    const report = await page.evaluate(() => {
      const wide = document.documentElement.scrollWidth - window.innerWidth;
      const rows = [...document.querySelectorAll('[data-testid="calendar"] .cal-row')].map((row) => {
        const box = row.getBoundingClientRect();
        const text = row.querySelector('.cal-text')?.getBoundingClientRect();
        return { right: box.right, textRight: text?.right ?? 0, height: box.height, cut: row.scrollHeight > row.clientHeight + 1 };
      });
      return { wide, rows, width: window.innerWidth };
    });
    expect(report.wide, 'the page scrolls sideways').toBeLessThanOrEqual(0);
    expect(report.rows.length).toBeGreaterThan(0);
    for (const row of report.rows) {
      expect(row.right, 'a row runs off the screen').toBeLessThanOrEqual(report.width);
      expect(row.textRight, 'a row’s text runs off the screen').toBeLessThanOrEqual(report.width);
      expect(row.height, 'a row is at least 44px tall').toBeGreaterThanOrEqual(44);
      expect(row.cut, 'a row cuts its text').toBe(false);
    }
    // The long name is whole on the page, not truncated with an ellipsis.
    await expect(rowOf(page, OVERDUE)).toContainText(OVERDUE);
  });
});

test('the next seven days are summed over the agenda, follow the chip chosen, and hide with amounts', async ({ page }) => {
  await openCalendar(page);
  const strip = page.getByRole('region', { name: 'Next 7 days' });
  await expect(strip).toContainText(/To pay · [1-9]/);
  await expect(strip).toContainText(/Expected · \d+/);
  await expect(strip).toContainText(/Overdue\s*[1-9]/);
  await expect(strip).toContainText(/Net expected\s*[+−-]?₹/);

  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Money expected' }).click();
  await expect(strip).toContainText('To pay · 0');

  await page.getByRole('button', { name: /Amounts shown/ }).click();
  await expect(strip).not.toContainText(/₹\s*[\d]/);
});

/**
 * A card's payment due (docs/design/calendar.md section 9, question 5). A card statement is a PDF and cannot be given to the import here, so the card and the dues it would write are
 * written through the API as the signed-in owner, with the policies that apply: the import's own writing is held by `statementImport` and the pgTAP file, and what is read back and drawn
 * is what this proves. The household is reset after the run, which clears them.
 */
function bundleEnv(): { url: string; key: string } {
  const text = readFileSync('.env', 'utf8');
  const read = (name: string): string => {
    const match = new RegExp(`^${name}=(.*)$`, 'm').exec(text);
    if (match?.[1] === undefined) throw new Error(`${name} is not in .env`);
    return match[1].trim().replace(/^["']|["']$/g, '');
  };
  return { url: read('VITE_SUPABASE_URL'), key: read('VITE_SUPABASE_PUBLISHABLE_KEY') };
}

const SOON = testName('calendar-card-soon');
const LAPSED = testName('calendar-card-lapsed');
const LONG_GONE = testName('calendar-card-long-gone');

test('a card’s payment due is on the agenda with its sum, says Check: for a week once it has passed, and is then let go', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#/overview');
  await expect(page.getByText(/^(Loading|Reading)…$/)).toHaveCount(0, { timeout: 30_000 });
  const session = await page.evaluate(() => {
    let token = '';
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? '';
      if (key.startsWith('sb-') && key.endsWith('-auth-token')) token = (JSON.parse(localStorage.getItem(key) ?? '{}') as { access_token?: string }).access_token ?? '';
    }
    return { token, household: localStorage.getItem('finance-buddy:household') ?? '' };
  });
  expect(session.token, 'a signed-in session').not.toBe('');
  expect(session.household, 'the household the run switched to').not.toBe('');

  const { url, key } = bundleEnv();
  const headers = { apikey: key, authorization: `Bearer ${session.token}`, 'content-type': 'application/json', prefer: 'return=representation' };
  const members = (await (await page.request.get(`${url}/rest/v1/member?household_id=eq.${session.household}&select=id&limit=1`, { headers })).json()) as { id: string }[];
  const memberId = members[0]?.id;
  expect(memberId, 'a member to hold the cards').toBeDefined();

  const cards = [
    { name: SOON, last4: '4242', due: istDay(4), minor: '2864000' },
    { name: LAPSED, last4: '4343', due: istDay(-3), minor: '150000' },
    { name: LONG_GONE, last4: '4444', due: istDay(-9), minor: '99900' },
  ];
  for (const card of cards) {
    const made = await page.request.post(`${url}/rest/v1/account`, {
      headers,
      data: { household_id: session.household, member_id: memberId, name: card.name, type: 'card', currency: 'INR', visibility: 'household', account_last4: card.last4 },
    });
    expect(made.ok(), await made.text()).toBe(true);
    const accountId = ((await made.json()) as { id: string }[])[0]?.id;
    const due = await page.request.post(`${url}/rest/v1/card_payment_due`, {
      headers,
      data: { household_id: session.household, account_id: accountId, statement_on: istDay(-20), due_on: card.due, amount_minor: card.minor, currency: 'INR' },
    });
    expect(due.ok(), await due.text()).toBe(true);
  }

  await openCalendar(page);
  // The cards are held by the household's first member, who may not be the one signed in: a card is its member's on Mine, and everyone's on Household.
  await page.getByRole('group', { name: 'Whose events' }).getByRole('button', { name: 'Household' }).click();
  const soon = rowOf(page, SOON);
  await expect(soon).toBeVisible({ timeout: 20_000 });
  await expect(soon).toContainText('••4242');
  await expect(soon).toContainText('Payment due');
  await expect(soon).toContainText('₹28,640.00');
  await expect(soon).toContainText('in 4 days');

  const lapsed = page.getByRole('region', { name: 'Overdue' }).getByRole('link').filter({ hasText: LAPSED });
  await expect(lapsed).toBeVisible();
  await expect(lapsed).toContainText('₹1,500.00');
  await expect(lapsed).toContainText(/Check: 3 days ago/);

  // Nine days on, a bill the statements have not said was paid is not called out for ever: it is not on the page.
  await expect(page.getByTestId('calendar')).not.toContainText(LONG_GONE);

  await soon.click();
  await expect(page).toHaveURL((address) => /accounts/.test(address.hash));
});

const LOAN = testName('calendar-loan');

test('a monthly loan’s due day is set on the loan, refused when it is not a day, changed, and is on the agenda with its instalment', async ({ page }) => {
  test.setTimeout(120_000);
  const first = istDay(1);
  const later = ruleDay();
  const firstDay = Number(first.slice(8));
  // The form's day and the changed day are both within the next week, and neither is past the 28th, so no short month moves it.
  test.skip(firstDay > 28, 'tomorrow is past the 28th, which a short month would move');

  await page.goto('/#fire');
  await expect(page.getByText('Financial independence', { exact: true })).toBeVisible({ timeout: 20_000 });
  const toggle = page.getByRole('button', { name: /^Loans and policies/ }).first();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.getByLabel('Name', { exact: true }).last().fill(LOAN);
  await page.getByLabel('Amount', { exact: true }).last().fill('32000');
  // The day is asked only of a monthly loan.
  await expect(page.getByLabel('Day of the month')).toHaveCount(0);
  await choose(page, 'Every', 'monthly');
  await page.getByLabel('Day of the month').fill('32');
  await page.getByRole('button', { name: 'Add a loan' }).click();
  await expect(page.getByText('The day is a whole day of the month, 1 to 31, or left empty.')).toBeVisible();
  await page.getByLabel('Day of the month').fill(String(firstDay));
  await page.getByRole('button', { name: 'Add a loan' }).click();

  const row = page.locator('li', { hasText: LOAN });
  const words = row.getByTestId('loan-due-day');
  await expect(words).toContainText(`Leaves on the`, { timeout: 20_000 });
  await expect(words).toContainText(/of each month/);

  await row.getByRole('button', { name: 'Change the day' }).click();
  await row.getByLabel('Day of the month').fill('0');
  await row.getByRole('button', { name: 'Save the day' }).click();
  await expect(row.getByText('The day is a whole day of the month, 1 to 31, or left empty.')).toBeVisible();
  await row.getByLabel('Day of the month').fill(String(Number(later.day.slice(8))));
  await row.getByRole('button', { name: 'Save the day' }).click();
  await expect(row.getByRole('button', { name: 'Change the day' })).toBeVisible({ timeout: 20_000 });

  await openCalendar(page);
  await page.getByRole('group', { name: 'Whose events' }).getByRole('button', { name: 'Household' }).click();
  const loan = rowOf(page, LOAN);
  await expect(loan.first()).toBeVisible({ timeout: 20_000 });
  await expect(loan.first()).toContainText('Payment due');
  await expect(loan.first()).toContainText('₹32,000.00');
  await expect(loan.first()).toContainText(`in ${String(later.offset)} days`);

  // The row opens the plan with the loans open, and the loan in view.
  await loan.first().click();
  await expect(page.getByRole('button', { name: /^Loans and policies/ }).first()).toHaveAttribute('aria-expanded', 'true', { timeout: 20_000 });
  await expect(page.locator('li', { hasText: LOAN })).toBeInViewport({ timeout: 20_000 });
});

// A loan cannot be deleted, and one with no balance recorded marks the Overview's net worth and adds to the year's spending, which the specs that read them after this one would find.
// So the household goes back to the seed, as the teardown does at the end of the run (as loan-payment.spec does). Without a household of its own there is nothing it may reset.
test('the loan it made is cleared, so what the other specs read is the seed’s', async ({ page }) => {
  test.setTimeout(180_000);
  const dedicated = testHouseholdName();
  test.skip(dedicated === null, 'there is no household of its own to reset');
  if (dedicated === null) return;
  await chooseHousehold(page, dedicated);
  await resetHousehold(page);
});
