/**
 * Money's search and filters (docs/roadmap.md 5.8; the MoneySearch board).
 *
 * Pure: the entries are the ones the caller could already read, and the day is passed in. A search can only narrow what arrived, so another
 * member's private entry, which never arrives, can never match. Voided entries are left out: the count and the totals are of what is shown.
 */

import { monthBounds, taxYearBounds, taxYearOf } from '../../domain/budget.ts';
import { CREDIT_LABEL } from '../../domain/credit.ts';
import type { IsoDate } from '../../lib/dates.ts';
import { money, type Money } from '../../lib/money.ts';
import type { Account, Credit, Expense, Member, Transfer } from '../../repo/types.ts';
import { mergeByDate, transferLine } from './ledgerLines.ts';

export type Period = 'month' | 'last-month' | 'three' | 'fy' | 'last-fy';
export const PERIODS: readonly { readonly id: Period; readonly label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'three', label: 'Last 3 months' },
  { id: 'fy', label: 'This tax year' },
  { id: 'last-fy', label: 'Last tax year' },
];

export type Kind = 'all' | 'spent' | 'in' | 'moved';
export const KINDS: readonly { readonly id: Kind; readonly label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'spent', label: 'Spent' },
  { id: 'in', label: 'Money in' },
  { id: 'moved', label: 'Moves' },
];

/** The first day of the month `back` months before the month of `date`. */
function monthStart(date: IsoDate, back: number): IsoDate {
  const months = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - back;
  return `${String(Math.floor(months / 12))}-${String((months % 12) + 1).padStart(2, '0')}-01`;
}

export function periodRange(period: Period, today: IsoDate): { from: IsoDate; to: IsoDate } {
  if (period === 'fy' || period === 'last-fy') {
    const { start, end } = taxYearBounds(taxYearOf(today) - (period === 'fy' ? 0 : 1));
    return { from: start, to: end };
  }
  if (period === 'last-month') {
    const { start, end } = monthBounds(monthStart(today, 1));
    return { from: start, to: end };
  }
  return { from: monthStart(today, period === 'three' ? 2 : 0), to: monthBounds(today).end };
}

export interface SearchData {
  readonly expenses: readonly Expense[];
  readonly credits: readonly Credit[];
  readonly transfers: readonly Transfer[];
  readonly categories: readonly { readonly id: string; readonly name: string }[];
  readonly accounts: readonly Account[];
  readonly members: readonly Member[];
}

export interface SearchFilters {
  readonly query: string;
  readonly kind: Kind;
  /** Empty for any account. */
  readonly accountId: string;
  /** Empty for anyone. */
  readonly memberId: string;
  readonly from: IsoDate;
  readonly to: IsoDate;
}

export type SearchRow =
  | { readonly kind: 'spending'; readonly date: IsoDate; readonly expense: Expense }
  | { readonly kind: 'credit'; readonly date: IsoDate; readonly credit: Credit }
  | { readonly kind: 'move'; readonly date: IsoDate; readonly transfer: Transfer };

export interface SearchResult {
  readonly rows: readonly SearchRow[];
  /** One figure per currency, never converted: a search is read in what was entered. */
  readonly totals: { readonly spent: readonly Money[]; readonly came: readonly Money[]; readonly refunded: readonly Money[]; readonly moved: readonly Money[] };
}

function totalled(amounts: readonly Money[]): Money[] {
  const byCurrency = new Map<string, Money>();
  for (const amount of amounts) {
    const so = byCurrency.get(amount.currency);
    byCurrency.set(amount.currency, money((so?.minor ?? 0n) + amount.minor, amount.currency));
  }
  return [...byCurrency.values()];
}

export function searchLedger(data: SearchData, filters: SearchFilters): SearchResult {
  const words = filters.query.toLowerCase().split(/\s+/).filter((word) => word !== '');
  const matches = (...texts: (string | null)[]): boolean => {
    const text = texts.filter((each) => each !== null).join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const within = (entry: { date: IsoDate; isVoided: boolean }): boolean => !entry.isVoided && entry.date >= filters.from && entry.date <= filters.to;
  const wants = (kind: Exclude<Kind, 'all'>): boolean => filters.kind === 'all' || filters.kind === kind;
  const categoryNames = new Map(data.categories.map((category) => [category.id, category.name]));
  const context = { accounts: data.accounts, members: data.members, viewerMemberId: '', privacy: true };

  // One chosen account lists only what names it; a move is nobody's, so one chosen member lists none.
  const spending =
    wants('spent')
      ? data.expenses.filter(
          (expense) =>
            within(expense) &&
            (filters.accountId === '' || expense.accountId === filters.accountId) &&
            (filters.memberId === '' || expense.member.id === filters.memberId) &&
            matches(expense.payee, expense.note, expense.categoryId === null ? null : (categoryNames.get(expense.categoryId) ?? null)),
        )
      : [];
  const credits = wants('in')
    ? data.credits.filter(
        (credit) =>
          within(credit) &&
          (filters.accountId === '' || credit.accountId === filters.accountId) &&
          (filters.memberId === '' || credit.memberId === filters.memberId) &&
          matches(credit.payer, credit.note, CREDIT_LABEL[credit.category]),
      )
    : [];
  const moves =
    wants('moved') && filters.memberId === ''
      ? data.transfers.filter((transfer) => {
          if (!within(transfer) || (filters.accountId !== '' && transfer.fromAccountId !== filters.accountId && transfer.toAccountId !== filters.accountId)) return false;
          // The line's own name and second line hold the note and both accounts.
          const line = transferLine(transfer, context);
          return matches(line.title, line.sub);
        })
      : [];

  const rows: SearchRow[] = [
    ...spending.map((expense): SearchRow => ({ kind: 'spending', date: expense.date, expense })),
    ...credits.map((credit): SearchRow => ({ kind: 'credit', date: credit.date, credit })),
    ...moves.map((transfer): SearchRow => ({ kind: 'move', date: transfer.date, transfer })),
  ];
  return {
    rows: mergeByDate(rows),
    totals: {
      spent: totalled(spending.map((expense) => expense.amount)),
      came: totalled(credits.filter((credit) => credit.category !== 'refund').map((credit) => credit.amount)),
      refunded: totalled(credits.filter((credit) => credit.category === 'refund').map((credit) => credit.amount)),
      moved: totalled(moves.map((transfer) => transfer.amount)),
    },
  };
}
