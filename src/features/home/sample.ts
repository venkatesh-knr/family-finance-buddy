/**
 * The invented family the public pages show (docs/design/home-page.md section 5): Meera, Arjun and Asha. Every figure on
 * the home page comes from here, in whole rupees, and sample.test.ts adds them up. No real figure or name is ever used.
 */

import { fireLadder, fireProjection, type Projection } from '../../domain/fire.ts';
import { money } from '../../lib/money.ts';

export const rupees = (amount: number): string => `₹${amount.toLocaleString('en-IN')}`;
/** Two decimals: where figures are added on screen, one decimal would not add up. */
export const crore2 = (amount: number): string => `₹${(amount / 10_000_000).toFixed(2)}Cr`;
export const crore = (amount: number): string => `₹${(amount / 10_000_000).toFixed(1)}Cr`;
export const lakh = (amount: number): string => `₹${(amount / 100_000).toFixed(1)}L`;

export const CLASSES = ['Mutual funds', 'Shares', 'Deposits', 'Retirement'] as const;

export const HOLDINGS = [
  { group: 0, name: 'Nifty 50 index fund', who: 'Meera', detail: '2,614.208 units', value: 680_000, cost: 490_000 },
  { group: 0, name: 'Flexi cap fund', who: 'Arjun', detail: '9,540.117 units', value: 860_000, cost: 610_000 },
  { group: 0, name: 'Liquid fund', who: 'Meera', detail: 'Emergency fund', value: 600_000, cost: 570_000 },
  { group: 1, name: 'Software company', who: 'Meera', detail: '220 shares', value: 350_000, cost: 240_000 },
  { group: 1, name: 'Private bank', who: 'Meera', detail: '150 shares', value: 260_000, cost: 210_000 },
  { group: 1, name: 'Power company', who: 'Arjun', detail: '400 shares', value: 160_000, cost: 120_000 },
  { group: 1, name: 'Car maker', who: 'Asha', detail: '190 shares', value: 190_000, cost: 200_000 },
  { group: 2, name: 'Fixed deposit, 7.1%', who: 'Meera', detail: 'Matures 14 Mar 2027', value: 300_000, cost: 280_000 },
  { group: 2, name: 'Fixed deposit, 7.4%', who: 'Arjun', detail: 'Matures 2 Aug 2027', value: 520_000, cost: 500_000 },
  { group: 3, name: 'PPF', who: 'Meera', detail: 'Open until Mar 2034', value: 560_000, cost: null },
  { group: 3, name: 'EPF', who: 'Arjun', detail: 'From payroll', value: 340_000, cost: null },
] as const;

export type SampleHolding = (typeof HOLDINGS)[number];

export function byClass(): readonly { readonly name: string; readonly total: number }[] {
  return CLASSES.map((name, i) => ({ name, total: HOLDINGS.filter((h) => h.group === i).reduce((sum, h) => sum + h.value, 0) }));
}

export const HOME = { value: 6_500_000, loanLeft: 2_400_000, cost: 4_850_000, work: 320_000, upSinceBought: 1_330_000 } as const;

const holdings = HOLDINGS.reduce((sum, h) => sum + h.value, 0);

export const NET_WORTH = {
  holdings,
  owned: holdings + HOME.value,
  owed: HOME.loanLeft,
  worth: holdings + HOME.value - HOME.loanLeft,
} as const;

/** Held abroad and kept in dollars: two holdings, not converted. */
export const ABROAD = { dollars: 4_860, holdings: 2 } as const;

export const WORTH_CHANGE = 140_000;

export const POLICIES = [
  { name: 'Term cover', what: 'Arjun · renews 14 Jan', cover: 10_000_000, premium: 18_900 },
  { name: 'Family health', what: '4 people · renews 2 Jun', cover: 1_000_000, premium: 28_600 },
  { name: 'Car', what: 'Meera · no renewal date', cover: 600_000, premium: 12_400 },
] as const;

/** Life cover suggested: what is owed, and so many years of spending, less what is held. */
export const COVER = { years: 15, termCover: POLICIES[0].cover } as const;

export const GAINS = { longTerm: 84_000, shortTerm: 12_000, allowance: 125_000 } as const;

export const PRIVATE = { gift: 6_500, ashaSpending: 1_200 } as const;

export const CATEGORY_SPEND = [18_200, 15_000, 12_000, 9_600, 7_400, 6_200] as const;

const spent = CATEGORY_SPEND.reduce((sum, value) => sum + value, 0);

export const MONTH = { cameIn: 185_000, spent, invested: 52_000, inBank: 185_000 - spent - 52_000 } as const;

export const ENTRIES = [
  { day: '30 Dec', what: 'Weekly vegetables', category: 'Groceries', icon: 'cart', who: 'Meera', amount: 1_480, private: false },
  { day: '28 Dec', what: 'Monthly groceries', category: 'Groceries', icon: 'cart', who: 'Meera', amount: 2_350, private: false },
  { day: '27 Dec', what: 'Family dinner', category: 'Eating out', icon: 'cup', who: 'Arjun', amount: 3_500, private: false },
  { day: '24 Dec', what: 'Cab to the airport', category: 'Travel', icon: 'car', who: 'Meera', amount: 1_250, private: true },
  { day: '22 Dec', what: 'Dental treatment', category: 'Health', icon: 'health', who: 'Arjun', amount: 12_000, private: false },
  { day: '18 Dec', what: 'Electricity', category: 'Bills', icon: 'bill', who: 'Meera', amount: 2_140, private: false },
  { day: '12 Dec', what: 'School term fees', category: 'School', icon: 'book', who: 'Arjun', amount: 15_000, private: false },
  { day: '9 Dec', what: 'Lunch with friends', category: 'Eating out', icon: 'cup', who: 'Meera', amount: 900, private: true },
  { day: '6 Dec', what: 'Broadband and mobile', category: 'Bills', icon: 'bill', who: 'Meera', amount: 1_899, private: false },
  { day: '4 Dec', what: 'Supermarket', category: 'Groceries', icon: 'cart', who: 'Arjun', amount: 4_620, private: false },
] as const;

export const CATEGORIES = ['Groceries', 'School', 'Health', 'Bills', 'Travel', 'Eating out'] as const;

/** Meera's own share of December, by category: what "Mine" shows. */
export const CATEGORY_SPEND_MINE = [8_200, 0, 0, 9_600, 3_400, 2_700] as const;

export const MONEY_IN = [
  { who: 'Meera', amount: 105_000 },
  { who: 'Arjun', amount: 80_000 },
] as const;

export const INVESTED_MINE = 30_000;

export const ABROAD_HOLDINGS = [
  { name: 'US S&P 500 ETF', who: 'Meera', detail: '2.0814 units', dollars: 1_240, up: 14.8, icon: 'fund' },
  { name: 'US chip maker', who: 'Arjun', detail: '18.5 shares', dollars: 3_620, up: 31.2, icon: 'share' },
] as const;

/** One holding's own page: its facts and its latest transactions, in the order of HOLDINGS. */
export const HOLDING_PAGES: readonly { readonly facts: readonly (readonly [string, string])[]; readonly latest: readonly (readonly [string, string, string])[] }[] = [
  { facts: [['Units', '2,614.208'], ['Latest NAV', '₹260.12 on 31 Dec'], ['Purchases', '42 monthly instalments']], latest: [['5 Dec 2026', '57.890 units', '₹15,000'], ['5 Nov 2026', '58.412 units', '₹15,000'], ['5 Oct 2026', '59.103 units', '₹15,000']] },
  { facts: [['Units', '9,540.117'], ['Latest NAV', '₹90.15 on 31 Dec'], ['Purchases', '61 monthly instalments']], latest: [['10 Dec 2026', '133.120 units', '₹12,000'], ['10 Nov 2026', '134.902 units', '₹12,000']] },
  { facts: [['Set aside for', 'Emergency fund'], ['Covers', '8.8 months of spending'], ['Purchases', '3']], latest: [['2 Jun 2026', 'Top-up', '₹1,00,000'], ['11 Jan 2026', 'Top-up', '₹2,00,000']] },
  { facts: [['Shares', '220'], ['Latest price', '₹1,590.90 on 31 Dec'], ['Held since', 'Aug 2021']], latest: [['14 Mar 2024', 'Bonus, 1 for 1', '110 shares'], ['19 Aug 2021', '110 shares', '₹2,40,000']] },
  { facts: [['Shares', '150'], ['Latest price', '₹1,733.30 on 31 Dec'], ['Held since', 'Feb 2023']], latest: [['8 Feb 2023', '150 shares', '₹2,10,000']] },
  { facts: [['Shares', '400'], ['Latest price', '₹400.00 on 31 Dec'], ['Held since', 'May 2024']], latest: [['22 May 2024', '400 shares', '₹1,20,000']] },
  { facts: [['Shares', '190'], ['Latest price', '₹1,000.00 on 31 Dec'], ['Held since', 'Sep 2025']], latest: [['3 Sep 2025', '190 shares', '₹2,00,000']] },
  { facts: [['Rate', '7.1%, compounded quarterly'], ['Matures', '14 Mar 2027'], ['You get back', '₹3.00L']], latest: [['14 Mar 2026', 'Opened', '₹2,80,000']] },
  { facts: [['Rate', '7.4%, compounded quarterly'], ['Matures', '2 Aug 2027'], ['You get back', '₹5.38L']], latest: [['2 Aug 2026', 'Opened', '₹5,00,000']] },
  { facts: [['Paid in this year', '₹90,000 of ₹1,50,000'], ['Opens fully', 'Mar 2034'], ['Last deposit', '5 Dec 2026']], latest: [['5 Dec 2026', 'Deposit', '₹10,000'], ['5 Nov 2026', 'Deposit', '₹10,000']] },
  { facts: [['Each month', '₹7,200 from payroll'], ['Last passbook', '31 Mar 2026']], latest: [['31 Mar 2026', 'Balance read', '₹3,40,000']] },
];

export const SALES = [
  { name: 'Large cap fund', note: 'Sold 12 Jun · held 2 yr 3 mo', gain: 84_000, term: 'long term', icon: 'fund' },
  { name: 'Steel company', note: 'Sold 2 Sep · held 8 mo', gain: 12_000, term: 'short term', icon: 'share' },
] as const;

/** A year of spending, split for the FIRE tab, in percent. */
export const YEAR_SPLIT = [['Living', 75], ['Premiums', 7], ['One-offs', 18]] as const;

export const MINE_WORTH_CHANGE = 60_000;

export const EVENTS = [
  { day: 'Tue 5 Jan', what: 'Home loan payment', note: 'Payment due', amount: 26_400, inDays: 3, icon: 'home' },
  { day: 'Thu 7 Jan', what: 'Fixed deposit interest', note: 'Money expected', amount: 5_400, inDays: 5, icon: 'incoming' },
  { day: 'Thu 14 Jan', what: 'Term policy renews', note: 'Arjun', amount: 18_900, inDays: 12, icon: 'policy' },
  { day: 'Wed 20 Jan', what: 'Card bill, ••4821', note: 'Payment due', amount: 31_250, inDays: 18, icon: 'outgoing' },
  { day: 'Sun 14 Mar', what: 'Fixed deposit matures', note: 'Meera', amount: 300_000, inDays: 71, icon: 'deposit' },
] as const;

export const FIRE = { annualSpend: 820_000, multiple: 25, monthly: 52_000, returnPct: 10, inflationPct: 6, fromYear: 2027 } as const;

/** The sample's projection, by the app's own arithmetic (src/domain/fire.ts). */
export function sampleProjection(monthly: number = FIRE.monthly): Projection {
  const ladder = fireLadder({
    annualExpense: money(BigInt(FIRE.annualSpend) * 100n, 'INR'),
    multiplier: FIRE.multiple,
    inflationPct: FIRE.inflationPct,
    fromYear: FIRE.fromYear,
    years: 40,
  });
  return fireProjection({
    corpus: money(BigInt(NET_WORTH.holdings) * 100n, 'INR'),
    monthlyContribution: money(BigInt(monthly) * 100n, 'INR'),
    returnPct: FIRE.returnPct,
    stepUpPct: 0,
    ladder,
  });
}

const yearsOfSpending = COVER.years * FIRE.annualSpend;
export const SUGGESTED_COVER = NET_WORTH.owed + yearsOfSpending - NET_WORTH.holdings;
export const ALLOWANCE_LEFT = GAINS.allowance - GAINS.longTerm;
