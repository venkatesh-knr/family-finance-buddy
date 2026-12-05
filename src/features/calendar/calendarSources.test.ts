import { describe, expect, it } from 'vitest';
import { calendarEvents } from '../../domain/calendar.ts';
import { money } from '../../lib/money.ts';
import type { Account, CardPaymentDue, DepositRenewal, FixedIncomeTerms, Holding, IncomeRule, InsurancePolicy, Liability, PpfAccount, RecurringRule } from '../../repo/types.ts';
import { paidOutHoldings } from '../holdings/fixedIncomeRows.ts';
import { calendarSources, type CalendarRecords } from './calendarSources.ts';

const TODAY = '2026-11-16';

const holding = (id: string, name: string, memberId: string, over: Partial<Holding> = {}): Holding =>
  ({ id, member: { id: memberId }, instrument: { name }, isArchived: false, visibility: 'household', ...over }) as unknown as Holding;

const terms = (over: Partial<FixedIncomeTerms> = {}): FixedIncomeTerms => ({
  holdingId: 'd1',
  householdId: 'hh',
  kind: 'deposit',
  principal: money(10_000_000n, 'INR'),
  ratePct: '7.500',
  start: '2026-05-05',
  maturity: '2026-12-05',
  compounding: 'yearly',
  couponFrequency: null,
  rating: null,
  repayMode: null,
  autoRenew: false,
  renewalRatePct: null,
  institution: null,
  accountLast4: null,
  note: null,
  paidVia: null,
  payoutAccountId: null,
  ...over,
});

const policy = (over: Partial<InsurancePolicy> = {}): InsurancePolicy => ({
  id: 'p1',
  name: 'HDFC Life term plan',
  kind: 'term_life',
  premium: money(1_840_000n, 'INR'),
  cadence: 'yearly',
  memberId: 'm1',
  isLapsed: false,
  insurer: null,
  policyLast4: null,
  cover: null,
  startedOn: null,
  premiumsEndOn: null,
  lapsedOn: null,
  renewalOn: '2026-11-13',
  note: null,
  linkedHoldingId: null,
  ...over,
});

const rule = (over: Partial<RecurringRule> = {}): RecurringRule =>
  ({
    id: 'r1',
    householdId: 'hh',
    name: 'Rent',
    categoryId: 'c1',
    memberId: 'm1',
    amount: money(3_200_000n, 'INR'),
    cadence: 'monthly',
    dueDay: 17,
    nextDue: '2026-11-17',
    payee: null,
    method: null,
    visibility: 'household',
    autoPost: false,
    reminderDays: 0,
    status: 'active',
    ...over,
  }) as RecurringRule;

const records = (over: Partial<CalendarRecords> = {}): CalendarRecords => ({
  holdings: [],
  fixedIncome: { terms: [], renewals: [] as DepositRenewal[] },
  paidOut: new Map(),
  policies: [],
  expenseRules: [],
  incomeRules: [] as IncomeRule[],
  accounts: [],
  cardDues: [],
  liabilities: [],
  ppfAccounts: [],
  ...over,
});

const events = (input: CalendarRecords, viewer = 'm1') =>
  calendarEvents({ today: TODAY, from: TODAY, to: '2027-02-28', sources: calendarSources(input), viewer: { memberId: viewer } });

describe('the calendar’s sources, from what the repository returns', () => {
  it('names a deposit by its holding and gives it the member and the maturity', () => {
    const list = events(records({ holdings: [holding('d1', 'SBI FD 2', 'm1')], fixedIncome: { terms: [terms()], renewals: [] } }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ day: '2026-12-05', kind: 'matures', title: 'SBI FD 2', memberId: 'm1', source: { kind: 'holding', id: 'd1' } });
  });

  it('CAL-I4 — has no event for terms whose holding the viewer cannot read', () => {
    // Another member’s personal holding does not arrive in the listing at all; its terms are not guessed at.
    const list = events(records({ holdings: [], fixedIncome: { terms: [terms()], renewals: [] } }));
    expect(list).toEqual([]);
  });

  it('CAL-I6 — has no event for a deposit that has paid out, read as the Holdings screen reads it', () => {
    const done = terms({ maturity: '2026-11-10' });
    const paidOut = paidOutHoldings([done], [], TODAY);
    expect(paidOut.has('d1')).toBe(true);
    expect(events(records({ holdings: [holding('d1', 'SBI FD 2', 'm1')], fixedIncome: { terms: [done], renewals: [] }, paidOut }))).toEqual([]);
  });

  it('has no event for an archived holding', () => {
    expect(events(records({ holdings: [holding('d1', 'SBI FD 2', 'm1', { isArchived: true })], fixedIncome: { terms: [terms()], renewals: [] } }))).toEqual([]);
  });

  it('is the household’s whichever member a policy names, and keeps a floater as nobody’s', () => {
    const list = events(records({ policies: [policy({ memberId: 'm2' }), policy({ id: 'p2', name: 'Family floater', memberId: null, renewalOn: '2026-12-01' })] }), 'm1');
    expect(list.map((event) => [event.title, event.memberId])).toEqual([
      ['HDFC Life term plan', 'm2'],
      ['Family floater', null],
    ]);
  });

  it('puts an expense rule and an income rule on the calendar as a payment and as money expected', () => {
    const income = { ...rule({ id: 'i1', name: 'Salary', nextDue: '2026-11-30' }), accountId: null, category: 'salary' } as unknown as IncomeRule;
    const list = events(records({ expenseRules: [rule()], incomeRules: [income] }));
    expect(list.filter((event) => event.day <= '2026-11-30').map((event) => [event.title, event.kind])).toEqual([
      ['Rent', 'payment'],
      ['Salary', 'expected'],
    ]);
  });

  it('CAL-I4 — leaves out a rule that is another member’s and private', () => {
    expect(events(records({ expenseRules: [rule({ memberId: 'm2', visibility: 'personal' })] }), 'm1')).toEqual([]);
    expect(events(records({ expenseRules: [rule({ memberId: 'm2', visibility: 'personal' })] }), 'm2').length).toBeGreaterThan(0);
  });
});

describe('a card’s payment due, from the statements the repository returns', () => {
  const card = (over: Partial<Account> = {}): Account =>
    ({ id: 'c1', memberId: 'm1', name: 'HDFC Regalia', last4: '1188', type: 'card', currency: 'INR', isArchived: false, ...over }) as Account;
  const due = (over: Partial<CardPaymentDue> = {}): CardPaymentDue => ({
    id: 'd1',
    householdId: 'hh',
    accountId: 'c1',
    statementOn: '2026-11-17',
    dueOn: '2026-12-05',
    amount: money(2_864_000n, 'INR'),
    ...over,
  });

  it('names the card with its last four, once, and gives it the card’s member', () => {
    const list = events(records({ accounts: [card()], cardDues: [due()] }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ day: '2026-12-05', kind: 'payment', title: 'HDFC Regalia ••1188', memberId: 'm1', source: { kind: 'card', id: 'c1' } });
    expect(events(records({ accounts: [card({ name: 'HDFC Bank ••1188' })], cardDues: [due()] }))[0]?.title).toBe('HDFC Bank ••1188');
    expect(events(records({ accounts: [card({ last4: null })], cardDues: [due()] }))[0]?.title).toBe('HDFC Regalia');
  });

  it('CAL-I4 — has no event for a due whose card the viewer cannot read, which is not guessed at', () => {
    expect(events(records({ accounts: [], cardDues: [due()] }))).toEqual([]);
  });

  it('CAL-I6 — has none for an archived card', () => {
    expect(events(records({ accounts: [card({ isArchived: true })], cardDues: [due()] }))).toEqual([]);
  });

  it('is the latest statement’s due, each card by its own', () => {
    const list = events(
      records({
        accounts: [card(), card({ id: 'c2', name: 'Axis Magnus', last4: '4321' })],
        cardDues: [due({ id: 'old', statementOn: '2026-10-17', dueOn: '2026-11-17' }), due(), due({ id: 'd2', accountId: 'c2', dueOn: '2026-12-09' })],
      }),
    );
    expect(list.map((event) => [event.title, event.day])).toEqual([
      ['HDFC Regalia ••1188', '2026-12-05'],
      ['Axis Magnus ••4321', '2026-12-09'],
    ]);
  });
});

describe('a loan’s due day, from the loans the repository returns', () => {
  const loan = (over: Partial<Liability> = {}): Liability =>
    ({ id: 'l1', name: 'Home loan', kind: 'home_loan', currency: 'INR', instalment: money(4_500_000n, 'INR'), cadence: 'monthly', memberId: 'm1', isClosed: false, outstanding: null, outstandingAsOf: null, dueDay: 5, ...over }) as Liability;

  it('gives a monthly loan with a day an event on it each month, in the loan’s own currency', () => {
    const list = events(records({ liabilities: [loan()] }));
    expect(list.slice(0, 2).map((event) => event.day)).toEqual(['2026-12-05', '2027-01-05']);
    expect(list[0]).toMatchObject({ kind: 'payment', title: 'Home loan', memberId: 'm1', source: { kind: 'loan', id: 'l1' } });
    expect(list[0]?.amount).toEqual(money(4_500_000n, 'INR'));
  });

  it('CAL-I3 — has none for a loan with no day, which is not guessed', () => {
    expect(events(records({ liabilities: [loan({ dueDay: null })] }))).toEqual([]);
  });

  it('CAL-I6 — has none for a closed loan', () => {
    expect(events(records({ liabilities: [loan({ isClosed: true })] }))).toEqual([]);
  });

  it('has none for a card’s EMI debt, whose date is its statement’s due', () => {
    expect(events(records({ liabilities: [loan({ cardAccountId: 'c1' })] }))).toEqual([]);
  });
});

describe('a PPF’s maturity, from the accounts the repository returns', () => {
  const ppf = (over: Partial<PpfAccount> = {}): PpfAccount =>
    ({ holdingId: 'h1', institution: null, accountLast4: null, openingDate: '2026-03-31', openingBalance: money(100_000_000n, 'INR'), openedOn: '2015-08-10', note: null, ...over }) as PpfAccount;
  const held = [holding('h1', 'PPF at SBI', 'm1')];

  it('gives an account with an opening day one event, on 31 March fifteen financial years on, named for its holding and with no amount', () => {
    const list = calendarEvents({ today: TODAY, from: TODAY, to: '2031-12-31', sources: calendarSources(records({ holdings: held, ppfAccounts: [ppf()] })), viewer: { memberId: 'm1' } });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ day: '2031-03-31', kind: 'matures', title: 'PPF at SBI', memberId: 'm1', source: { kind: 'holding', id: 'h1' } });
    expect(list[0]?.amount).toBeNull();
  });

  it('CAL-I3 — has none for an account whose opening day nobody has said, and does not use the balance’s date', () => {
    expect(events(records({ holdings: held, ppfAccounts: [ppf({ openedOn: null })] }))).toEqual([]);
  });

  it('CAL-I4 — has none for an account whose holding the viewer cannot read', () => {
    expect(events(records({ holdings: [], ppfAccounts: [ppf()] }))).toEqual([]);
  });

  it('CAL-I6 — has none for an archived holding', () => {
    expect(events(records({ holdings: [holding('h1', 'PPF at SBI', 'm1', { isArchived: true })], ppfAccounts: [ppf()] }))).toEqual([]);
  });

  it('is a personal holding’s own, and another member’s is not shown to the viewer', () => {
    const personal = [holding('h1', 'PPF at SBI', 'm2', { visibility: 'personal' })];
    const window = { today: TODAY, from: TODAY, to: '2031-12-31' } as const;
    const sources = calendarSources(records({ holdings: personal, ppfAccounts: [ppf()] }));
    expect(calendarEvents({ ...window, sources, viewer: { memberId: 'm1' } })).toEqual([]);
    expect(calendarEvents({ ...window, sources, viewer: { memberId: 'm2' } })).toHaveLength(1);
  });

  it('has none once the maturity has passed', () => {
    expect(events(records({ holdings: held, ppfAccounts: [ppf({ openedOn: '2000-04-01' })] }))).toEqual([]);
  });
});
