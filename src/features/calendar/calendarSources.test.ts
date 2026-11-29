import { describe, expect, it } from 'vitest';
import { calendarEvents } from '../../domain/calendar.ts';
import { money } from '../../lib/money.ts';
import type { DepositRenewal, FixedIncomeTerms, Holding, IncomeRule, InsurancePolicy, RecurringRule } from '../../repo/types.ts';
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
