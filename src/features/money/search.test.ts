import { describe, expect, it } from 'vitest';
import { money } from '../../lib/money.ts';
import type { Account, Credit, Expense, Member, Transfer } from '../../repo/types.ts';
import { periodRange, searchLedger, type SearchFilters } from './search.ts';

/**
 * Money's search and filters (docs/roadmap.md 5.8; the MoneySearch board): payee, note and category over what the caller can read, filters for the
 * period, the kind, the account and who, and a count and totals of what is shown. Private rows of others never arrive, so none can match.
 */

const members = [
  { id: 'm-1', displayName: 'Venkat', colour: 'c1', isArchived: false },
  { id: 'm-2', displayName: 'Meera', colour: 'c2', isArchived: false },
] as Member[];
const accounts = [
  { id: 'a-1', name: 'HDFC', type: 'savings', last4: '4021' },
  { id: 'a-2', name: 'Axis', type: 'card', last4: '9000' },
] as Account[];
const categories = [{ id: 'c-fuel', name: 'Fuel' }, { id: 'c-food', name: 'Groceries' }];

const inr = (minor: bigint) => money(minor, 'INR');
const expense = (id: string, patch: Partial<Expense>): Expense =>
  ({ id, member: members[0], categoryId: null, accountId: null, date: '2026-12-08', amount: inr(100n), payee: null, note: null, isVoided: false, visibility: 'household', ...patch }) as Expense;
const credit = (id: string, patch: Partial<Credit>): Credit =>
  ({ id, memberId: 'm-1', accountId: 'a-1', category: 'salary', amount: inr(100n), date: '2026-12-01', payer: null, note: null, isVoided: false, visibility: 'household', ...patch }) as Credit;
const move = (id: string, patch: Partial<Transfer>): Transfer =>
  ({ id, fromAccountId: 'a-1', toAccountId: 'a-2', amount: inr(100n), date: '2026-12-02', note: null, isVoided: false, ...patch }) as Transfer;

const data = {
  expenses: [
    expense('e-1', { payee: 'Indian Oil', categoryId: 'c-fuel', amount: inr(240000n) }),
    expense('e-2', { payee: 'HP Petrol', categoryId: 'c-fuel', accountId: 'a-2', amount: inr(190000n), date: '2026-11-29', member: members[1]! }),
    expense('e-3', { payee: 'More', note: 'fuel can', categoryId: 'c-food', amount: money(4000n, 'USD'), date: '2026-11-21' }),
    expense('e-4', { payee: 'Indian Oil', categoryId: 'c-fuel', isVoided: true }),
  ],
  credits: [credit('c-1', { payer: 'Acme', amount: inr(5000000n) }), credit('c-2', { category: 'refund', payer: 'Fuel station', amount: inr(5000n), accountId: 'a-2' })],
  transfers: [move('t-1', { note: 'fuel card bill', amount: inr(700000n) })],
  categories,
  accounts,
  members,
};

const all: SearchFilters = { query: '', kind: 'all', accountId: '', memberId: '', from: '2026-10-01', to: '2026-12-31' };
const ids = (result: ReturnType<typeof searchLedger>) => result.rows.map((row) => (row.kind === 'spending' ? row.expense.id : row.kind === 'credit' ? row.credit.id : row.transfer.id));

describe('searching the ledger', () => {
  it('matches the payee, the note and the category, whatever the case, newest first, and never a voided entry', () => {
    expect(ids(searchLedger(data, { ...all, kind: 'spent', query: 'FUEL' }))).toEqual(['e-1', 'e-2', 'e-3']);
    expect(ids(searchLedger(data, { ...all, kind: 'spent', query: 'indian' }))).toEqual(['e-1']);
  });

  it('asks for every word typed', () => {
    expect(ids(searchLedger(data, { ...all, query: 'oil fuel' }))).toEqual(['e-1']);
  });

  it('matches money in by payer and category, and a move by its note and its accounts', () => {
    expect(ids(searchLedger(data, { ...all, query: 'salary' }))).toEqual(['c-1']);
    expect(ids(searchLedger(data, { ...all, kind: 'moved', query: 'axis' }))).toEqual(['t-1']);
    expect(ids(searchLedger(data, { ...all, kind: 'moved', query: 'fuel card' }))).toEqual(['t-1']);
  });

  it('keeps to the period, both ends included', () => {
    expect(ids(searchLedger(data, { ...all, kind: 'spent', from: '2026-11-21', to: '2026-11-29' }))).toEqual(['e-2', 'e-3']);
  });

  it('keeps to one account: spending paid from it, money into it and moves either way, and nothing that names no account', () => {
    expect(ids(searchLedger(data, { ...all, accountId: 'a-2' }))).toEqual(['t-1', 'c-2', 'e-2']);
  });

  it('keeps to one member, where a move belongs to nobody and so is not listed', () => {
    expect(ids(searchLedger(data, { ...all, memberId: 'm-2' }))).toEqual(['e-2']);
  });

  it('totals what is shown, each kind and each currency on its own and nothing converted', () => {
    const { totals } = searchLedger(data, all);
    expect(totals.spent).toEqual([inr(430000n), money(4000n, 'USD')]);
    expect(totals.came).toEqual([inr(5000000n)]);
    expect(totals.refunded).toEqual([inr(5000n)]);
    expect(totals.moved).toEqual([inr(700000n)]);
    expect(searchLedger(data, { ...all, query: 'nothing like this' }).totals.spent).toEqual([]);
  });
});

describe('the periods offered', () => {
  it('are whole IST months and tax years around the day given', () => {
    expect(periodRange('month', '2027-01-02')).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(periodRange('last-month', '2027-01-02')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodRange('three', '2027-01-02')).toEqual({ from: '2026-11-01', to: '2027-01-31' });
    expect(periodRange('fy', '2027-01-02')).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(periodRange('last-fy', '2027-01-02')).toEqual({ from: '2025-04-01', to: '2026-03-31' });
  });
});
