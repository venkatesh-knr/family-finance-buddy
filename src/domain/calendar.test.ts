import { afterEach, describe, expect, it, vi } from 'vitest';
import { money } from '../lib/money.ts';
import type { IsoDate } from '../lib/dates.ts';
import { calendarEvents, cardDueShown, type CalendarEvent, type CalendarSources, type CardDueSource, type FixedIncomeSource, type LoanSource, type PolicySource, type RuleSource, type SchemeSource } from './calendar.ts';
import type { FixedIncomePosition } from './fixed-income.ts';

/**
 * What falls due, and when (docs/design/calendar.md; the owner's answers of 29 November 2026). The sources are invented; today is given, as the function reads no clock.
 */

const inr = (minor: number) => money(BigInt(minor), 'INR');
const usd = (minor: number) => money(BigInt(minor), 'USD');
const day = (value: string) => value as IsoDate;

const none: CalendarSources = { fixedIncome: [], policies: [], expenseRules: [], incomeRules: [], cardDues: [], loans: [], schemes: [] };
const viewer = { memberId: 'me' };

const deposit = (over: Partial<FixedIncomePosition> = {}): FixedIncomePosition => ({
  holdingId: 'h1',
  kind: 'deposit',
  principal: inr(10_000_000),
  ratePct: '7.5',
  start: day('2025-12-10'),
  maturity: day('2026-12-10'),
  compounding: 'yearly',
  couponFrequency: null,
  autoRenew: false,
  renewalRatePct: null,
  repayMode: null,
  renewals: [],
  ...over,
});

const bond = (over: Partial<FixedIncomePosition> = {}): FixedIncomePosition => ({
  holdingId: 'b1',
  kind: 'bond',
  principal: inr(10_000_000),
  ratePct: '10',
  start: day('2025-09-01'),
  maturity: day('2028-09-01'),
  compounding: null,
  couponFrequency: 'half_yearly',
  autoRenew: false,
  renewalRatePct: null,
  repayMode: null,
  renewals: [],
  ...over,
});

const holding = (position: FixedIncomePosition, over: Partial<FixedIncomeSource> = {}): FixedIncomeSource => ({
  id: position.holdingId,
  title: position.kind === 'deposit' ? 'SBI FD 2' : 'GOI bond',
  memberId: 'me',
  visibility: 'household',
  position,
  isArchived: false,
  paidOut: false,
  ...over,
});

const policy = (over: Partial<PolicySource> = {}): PolicySource => ({
  id: 'p1',
  title: 'HDFC Life term plan',
  memberId: 'me',
  visibility: 'household',
  premium: inr(1_840_000),
  cadence: 'yearly',
  renewalOn: day('2026-12-02'),
  premiumsEndOn: null,
  isLapsed: false,
  ...over,
});

const rule = (over: Partial<RuleSource> = {}): RuleSource => ({
  id: 'r1',
  title: 'Rent',
  memberId: 'me',
  visibility: 'household',
  amount: inr(3_200_000),
  cadence: 'monthly',
  nextDue: day('2026-12-01'),
  status: 'active',
  ...over,
});

const cardDue = (over: Partial<CardDueSource> = {}): CardDueSource => ({
  id: 'c1',
  title: 'HDFC Regalia ••1188',
  memberId: 'me',
  visibility: 'household',
  isArchived: false,
  statementOn: day('2026-11-17'),
  dueOn: day('2026-12-05'),
  amount: inr(2_864_000),
  ...over,
});

const loan = (over: Partial<LoanSource> = {}): LoanSource => ({
  id: 'l1',
  title: 'Home loan',
  memberId: 'me',
  visibility: 'household',
  amount: inr(4_500_000),
  cadence: 'monthly',
  dueDay: 5,
  isClosed: false,
  ...over,
});

const scheme = (over: Partial<SchemeSource> = {}): SchemeSource => ({
  id: 'p1',
  title: 'PPF (SBI)',
  memberId: 'me',
  visibility: 'household',
  isArchived: false,
  maturesOn: day('2031-03-31'),
  ...over,
});

const read = (sources: Partial<CalendarSources>, today = '2026-11-29', from = '2026-11-29', to = '2027-02-28', who = viewer) =>
  calendarEvents({ today: day(today), from: day(from), to: day(to), sources: { ...none, ...sources }, viewer: who });

const summary = (events: readonly CalendarEvent[]) => events.map((event) => `${event.day} ${event.kind} ${event.title}`);

afterEach(() => {
  vi.useRealTimers();
});

describe('the events that exist today', () => {
  it('a deposit matures on its maturity day, for its maturity value, and says how far away that is', () => {
    const events = read({ fixedIncome: [holding(deposit())] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ day: '2026-12-10', kind: 'matures', title: 'SBI FD 2', overdue: false, daysAway: 11, source: { kind: 'holding', id: 'h1' } });
    expect(events[0]?.amount).toEqual(inr(10_750_000));
  });

  it('a bond pays a coupon each time its frequency comes round, to its maturity, and matures on its last day', () => {
    const events = read({ fixedIncome: [holding(bond())] }, '2026-11-29', '2026-11-29', '2027-09-30');
    expect(summary(events)).toEqual(['2027-03-01 coupon GOI bond', '2027-09-01 coupon GOI bond']);
    expect(events[0]?.amount).toEqual(inr(500_000));
  });

  it('a bond maturing in the window has its maturity too', () => {
    const events = read({ fixedIncome: [holding(bond({ maturity: day('2027-03-01') }))] }, '2026-11-29', '2026-11-29', '2027-03-31');
    expect(summary(events)).toEqual(['2027-03-01 coupon GOI bond', '2027-03-01 matures GOI bond']);
  });

  it('a policy’s premium is one event on its renewal day, saying it renews', () => {
    const events = read({ policies: [policy()] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ day: '2026-12-02', kind: 'policy', title: 'HDFC Life term plan', renews: true, source: { kind: 'policy', id: 'p1' } });
    expect(events[0]?.amount).toEqual(inr(1_840_000));
  });

  it('a monthly policy has a premium each month from its renewal day, and says renews only on the twelfth', () => {
    const events = read({ policies: [policy({ cadence: 'monthly', renewalOn: day('2026-12-02'), premium: inr(150_000) })] }, '2026-11-29', '2026-11-29', '2027-12-31');
    expect(events).toHaveLength(13);
    expect(events.filter((event) => event.renews).map((event) => event.day)).toEqual(['2026-12-02', '2027-12-02']);
    expect(events[1]).toMatchObject({ day: '2027-01-02', renews: false });
  });

  it('a recurring expense falls due on its next day and each cadence after it, across the window', () => {
    const events = read({ expenseRules: [rule()] }, '2026-11-29', '2026-11-29', '2027-02-28');
    expect(summary(events)).toEqual(['2026-12-01 payment Rent', '2027-01-01 payment Rent', '2027-02-01 payment Rent']);
    expect(events[0]?.amount).toEqual(inr(3_200_000));
  });

  it('a quarterly and a yearly rule step by their cadence', () => {
    const events = read({ expenseRules: [rule({ cadence: 'quarterly', nextDue: day('2026-12-15') }), rule({ id: 'r2', title: 'Insurance', cadence: 'yearly', nextDue: day('2027-01-20') })] }, '2026-11-29', '2026-11-29', '2027-06-30');
    expect(summary(events)).toEqual(['2026-12-15 payment Rent', '2027-01-20 payment Insurance', '2027-03-15 payment Rent', '2027-06-15 payment Rent']);
  });

  it('money expected is an income rule, on its own kind', () => {
    const events = read({ incomeRules: [rule({ id: 'i1', title: 'Salary', amount: inr(18_500_000), nextDue: day('2026-12-01') })] }, '2026-11-29', '2026-11-29', '2026-12-31');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'expected', title: 'Salary', source: { kind: 'income_rule', id: 'i1' } });
  });

  it('a SIP is a recurring rule, so it is a payment with the rule’s own amount in its own currency', () => {
    const events = read({ expenseRules: [rule({ id: 's1', title: 'Vanguard S&P 500 SIP', amount: usd(20_000), nextDue: day('2026-12-05') })] }, '2026-11-29', '2026-11-29', '2026-12-31');
    expect(events[0]?.amount).toEqual(usd(20_000));
  });
});

describe('the window', () => {
  it('includes its first and last day, and nothing outside', () => {
    const events = read({ expenseRules: [rule({ nextDue: day('2026-12-01') })] }, '2026-11-29', '2026-12-01', '2027-01-01');
    expect(summary(events)).toEqual(['2026-12-01 payment Rent', '2027-01-01 payment Rent']);
    expect(read({ expenseRules: [rule({ nextDue: day('2026-12-01') })] }, '2026-11-29', '2026-12-02', '2026-12-31')).toEqual([]);
  });

  it('is sorted by day, then by kind, then by title', () => {
    const events = read({
      policies: [policy({ renewalOn: day('2026-12-10'), title: 'Zeta' })],
      fixedIncome: [holding(deposit({ maturity: day('2026-12-10') }), { title: 'Alpha FD' })],
      expenseRules: [rule({ nextDue: day('2026-12-10'), title: 'Rent' }), rule({ id: 'r3', nextDue: day('2026-12-10'), title: 'Cable' })],
    }, '2026-11-29', '2026-11-29', '2026-12-31');
    expect(summary(events)).toEqual(['2026-12-10 matures Alpha FD', '2026-12-10 policy Zeta', '2026-12-10 payment Cable', '2026-12-10 payment Rent']);
  });
});

describe('overdue: a day has passed and its source has not moved on', () => {
  it('a recurring rule whose next day has passed is overdue, and says how many days ago', () => {
    const events = read({ expenseRules: [rule({ nextDue: day('2026-11-26') })] }, '2026-11-29', '2026-11-29', '2026-12-31');
    expect(events[0]).toMatchObject({ day: '2026-11-26', overdue: true, daysAway: -3 });
    expect(events[1]).toMatchObject({ day: '2026-12-26', overdue: false });
  });

  it('is shown whatever the window starts at, since a renewal that drops off a list when its day passes is what the calendar is for', () => {
    const events = read({ policies: [policy({ renewalOn: day('2026-11-01') })] }, '2026-11-29', '2026-12-15', '2027-02-28');
    expect(events[0]).toMatchObject({ day: '2026-11-01', overdue: true, daysAway: -28, renews: true });
  });

  it('a deposit past its maturity that has not been paid out is overdue on its maturity day', () => {
    const events = read({ fixedIncome: [holding(deposit({ maturity: day('2026-11-20') }))] });
    expect(events[0]).toMatchObject({ day: '2026-11-20', kind: 'matures', overdue: true, daysAway: -9 });
  });

  it('today is not overdue', () => {
    const events = read({ expenseRules: [rule({ nextDue: day('2026-11-29') })] }, '2026-11-29', '2026-11-29', '2026-11-30');
    expect(events[0]).toMatchObject({ overdue: false, daysAway: 0 });
  });

  it('shows no past premium of a monthly policy but the renewal that has not moved on', () => {
    const events = read({ policies: [policy({ cadence: 'monthly', renewalOn: day('2026-09-02'), premium: inr(150_000) })] }, '2026-11-29', '2026-11-29', '2026-12-31');
    expect(events.filter((event) => event.overdue).map((event) => event.day)).toEqual(['2026-09-02']);
    expect(events.filter((event) => !event.overdue).map((event) => event.day)).toEqual(['2026-12-02']);
  });
});

describe('a policy’s premiums before its renewal date', () => {
  it('shows each monthly premium between today and a renewal that is months away, and Renews only on the renewal', () => {
    const events = read({ policies: [policy({ cadence: 'monthly', renewalOn: day('2027-03-19'), premium: inr(150_000) })] }, '2026-11-29', '2026-11-29', '2027-03-31');
    expect(events.map((event) => [event.day, event.renews])).toEqual([
      ['2026-12-19', false],
      ['2027-01-19', false],
      ['2027-02-19', false],
      ['2027-03-19', true],
    ]);
  });

  it('shows the quarterly premiums before a yearly renewal, and none of them overdue', () => {
    const events = read({ policies: [policy({ cadence: 'quarterly', renewalOn: day('2027-09-10') })] }, '2026-11-29', '2026-11-29', '2027-09-30');
    expect(events.map((event) => event.day)).toEqual(['2026-12-10', '2027-03-10', '2027-06-10', '2027-09-10']);
    expect(events.some((event) => event.overdue)).toBe(false);
  });
});

describe('CAL-I1 — every event is derived from a record, and none is stored', () => {
  it('reading twice with one record changed differs by exactly that record’s events', () => {
    const base: Partial<CalendarSources> = { expenseRules: [rule()], policies: [policy()] };
    const before = read(base);
    const after = read({ ...base, policies: [policy({ renewalOn: day('2026-12-20') })] });
    expect(before.filter((event) => event.source.kind !== 'policy')).toEqual(after.filter((event) => event.source.kind !== 'policy'));
    expect(before.find((event) => event.source.kind === 'policy')?.day).toBe('2026-12-02');
    expect(after.find((event) => event.source.kind === 'policy')?.day).toBe('2026-12-20');
  });

  it('is the same when read twice from the same records', () => {
    const sources = { expenseRules: [rule()], fixedIncome: [holding(deposit())] };
    expect(read(sources)).toEqual(read(sources));
  });
});

describe('CAL-I2 — dates are calendar days and the function is given today', () => {
  it('reads no clock: the same answer whatever the machine thinks the date is', () => {
    const sources = { expenseRules: [rule({ nextDue: day('2026-11-26') })] };
    const normal = read(sources);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2031-01-01T00:00:00Z'));
    expect(read(sources)).toEqual(normal);
    vi.setSystemTime(new Date('2019-06-01T23:59:59Z'));
    expect(read(sources)).toEqual(normal);
  });

  it('works out overdue and the distance from the day it is given', () => {
    const sources = { policies: [policy({ renewalOn: day('2026-12-02') })] };
    expect(read(sources, '2026-12-01')[0]).toMatchObject({ overdue: false, daysAway: 1 });
    expect(read(sources, '2026-12-03', '2026-12-03')[0]).toMatchObject({ overdue: true, daysAway: -1 });
  });

  it('puts a renewal on 31 March on 31 March', () => {
    expect(read({ policies: [policy({ renewalOn: day('2027-03-31') })] }, '2027-03-01', '2027-03-01', '2027-04-30')[0]?.day).toBe('2027-03-31');
  });
});

describe('CAL-I3 — a date that is missing is not guessed', () => {
  it('a policy with no renewal date has no event, and is not listed as undated either', () => {
    expect(read({ policies: [policy({ renewalOn: null })] })).toEqual([]);
  });

  it('a deposit or bond whose terms the engine refuses has no event', () => {
    const broken = deposit({ renewals: [{ start: day('2030-01-01'), maturity: day('2031-01-01'), principal: inr(1), ratePct: '5', compounding: 'yearly' }] });
    expect(read({ fixedIncome: [holding(broken)] })).toEqual([]);
    expect(read({ fixedIncome: [holding(bond({ couponFrequency: null, repayMode: 'payout' }))] }, '2026-11-29', '2026-11-29', '2027-06-30')).toEqual([]);
  });

  it('a policy with no premium still has its renewal, with no amount', () => {
    const events = read({ policies: [policy({ premium: null })] });
    expect(events).toHaveLength(1);
    expect(events[0]?.amount).toBeNull();
  });
});

describe('CAL-I4 — an event is the viewer’s to see only if its source is', () => {
  it('leaves out another member’s personal rule and personal holding, and keeps the viewer’s own and the household’s', () => {
    const events = read({
      expenseRules: [
        rule({ id: 'mine', title: 'My private rule', visibility: 'personal', memberId: 'me' }),
        rule({ id: 'theirs', title: 'Their private rule', visibility: 'personal', memberId: 'other' }),
        rule({ id: 'shared', title: 'Shared rule', visibility: 'household', memberId: 'other' }),
      ],
      fixedIncome: [holding(deposit(), { id: 'h-theirs', title: 'Their private FD', visibility: 'personal', memberId: 'other' }), holding(deposit({ holdingId: 'h-mine' }), { title: 'My private FD', visibility: 'personal', memberId: 'me' })],
    });
    const titles = events.map((event) => event.title);
    expect(titles).toContain('My private rule');
    expect(titles).toContain('Shared rule');
    expect(titles).toContain('My private FD');
    expect(titles).not.toContain('Their private rule');
    expect(titles).not.toContain('Their private FD');
  });

  it('a contributor sees only their own personal sources', () => {
    const events = read({ incomeRules: [rule({ id: 'i1', title: 'Partner’s bonus', visibility: 'personal', memberId: 'partner' })] }, '2026-11-29', '2026-11-29', '2027-02-28', { memberId: 'contributor' });
    expect(events).toEqual([]);
  });
});

describe('CAL-I5 — an amount keeps its currency and is never added across currencies', () => {
  it('a day with a rupee and a dollar event has both, each in its own, and no total', () => {
    const events = read({
      expenseRules: [rule({ id: 'a', title: 'Rent', amount: inr(3_200_000), nextDue: day('2026-12-05') }), rule({ id: 'b', title: 'Vanguard SIP', amount: usd(20_000), nextDue: day('2026-12-05') })],
    }, '2026-11-29', '2026-11-29', '2026-12-31');
    expect(events.map((event) => event.amount?.currency).sort()).toEqual(['INR', 'USD']);
    for (const event of events) expect(Object.keys(event)).not.toContain('total');
  });

  it('is the source’s own figure, not one worked out for the calendar', () => {
    const events = read({ policies: [policy({ premium: inr(1_840_001) })] });
    expect(events[0]?.amount).toEqual(inr(1_840_001));
  });
});

describe('CAL-I6 — closed, lapsed, archived, paused and paid-out sources have no events', () => {
  it('a lapsed policy has none', () => {
    expect(read({ policies: [policy({ isLapsed: true })] })).toEqual([]);
  });

  it('a paused and an archived rule have none', () => {
    expect(read({ expenseRules: [rule({ status: 'paused' }), rule({ id: 'r2', status: 'archived' })], incomeRules: [rule({ id: 'i', status: 'paused' })] })).toEqual([]);
  });

  it('an archived holding has none, and neither has a deposit that matured and was paid out', () => {
    expect(read({ fixedIncome: [holding(deposit(), { isArchived: true })] })).toEqual([]);
    expect(read({ fixedIncome: [holding(deposit({ maturity: day('2026-11-20') }), { paidOut: true })] })).toEqual([]);
  });

  it('a policy’s premiums stop at the end of its premium term', () => {
    const events = read({ policies: [policy({ cadence: 'monthly', renewalOn: day('2026-12-02'), premiumsEndOn: day('2027-01-15') })] }, '2026-11-29', '2026-11-29', '2027-06-30');
    expect(events.map((event) => event.day)).toEqual(['2026-12-02', '2027-01-02']);
  });

  it('a bond’s coupons stop at its maturity', () => {
    const events = read({ fixedIncome: [holding(bond({ maturity: day('2027-03-01') }))] }, '2026-11-29', '2026-11-29', '2028-12-31');
    expect(events.filter((event) => event.kind === 'coupon').map((event) => event.day)).toEqual(['2027-03-01']);
  });
});

describe('a card’s payment due (calendar.md section 9, question 5)', () => {
  it('is an event on the day the latest statement says it is due, with that statement’s sum in the card’s own currency', () => {
    const events = read({ cardDues: [cardDue()] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ day: '2026-12-05', kind: 'payment', title: 'HDFC Regalia ••1188', overdue: false, daysAway: 6, source: { kind: 'card', id: 'c1' } });
    expect(events[0]?.amount).toEqual(inr(2_864_000));
  });

  it('is the latest statement’s only: a later statement supersedes an earlier one, whatever order they are given in', () => {
    const earlier = cardDue({ statementOn: day('2026-10-17'), dueOn: day('2026-11-05'), amount: inr(2_020_000) });
    const later = cardDue();
    expect(read({ cardDues: [later, earlier] }, '2026-10-30', '2026-10-30', '2026-12-31').map((event) => event.day)).toEqual(['2026-12-05']);
    expect(read({ cardDues: [earlier, later] }, '2026-10-30', '2026-10-30', '2026-12-31').map((event) => event.day)).toEqual(['2026-12-05']);
  });

  it('keeps each card’s own latest, and two cards on one day are two events, each with its own sum', () => {
    const other = cardDue({ id: 'c2', title: 'Axis Magnus ••4321', dueOn: day('2026-12-05'), amount: usd(15_000) });
    const events = read({ cardDues: [cardDue(), other] });
    expect(events.map((event) => event.title)).toEqual(['Axis Magnus ••4321', 'HDFC Regalia ••1188']);
    expect(events.map((event) => event.amount?.currency)).toEqual(['USD', 'INR']);
  });

  it('a due that has passed says so for seven days, whatever the window starts at, and is then no longer shown', () => {
    const at = (today: string) => read({ cardDues: [cardDue({ dueOn: day('2026-11-20') })] }, today, '2026-12-20', '2027-02-28');
    expect(at('2026-11-21')[0]).toMatchObject({ day: '2026-11-20', overdue: true, daysAway: -1 });
    expect(at('2026-11-27')[0]).toMatchObject({ overdue: true, daysAway: -7 });
    expect(at('2026-11-28')).toEqual([]);
  });

  it('today’s is not overdue', () => {
    expect(read({ cardDues: [cardDue({ dueOn: day('2026-11-29') })] })[0]).toMatchObject({ overdue: false, daysAway: 0 });
  });

  it('is left out of a window it is not in', () => {
    expect(read({ cardDues: [cardDue()] }, '2026-11-29', '2026-12-06', '2026-12-31')).toEqual([]);
  });

  it('CAL-I6 — an archived card has none', () => {
    expect(read({ cardDues: [cardDue({ isArchived: true })] })).toEqual([]);
  });

  it('CAL-I4 — is the viewer’s to see only if its card is, and it is the card’s member’s for Mine and Household', () => {
    expect(read({ cardDues: [cardDue({ visibility: 'personal', memberId: 'other' })] })).toEqual([]);
    expect(read({ cardDues: [cardDue({ memberId: 'other' })] })[0]).toMatchObject({ memberId: 'other' });
  });

  it('CAL-I1 — is derived from the records: the same statement read twice gives the same event, and a newer statement changes exactly this card’s', () => {
    const before = read({ cardDues: [cardDue()], expenseRules: [rule()] });
    const after = read({ cardDues: [cardDue(), cardDue({ statementOn: day('2026-12-17'), dueOn: day('2027-01-05'), amount: inr(1) })], expenseRules: [rule()] }, '2026-11-29', '2026-11-29', '2027-02-28');
    expect(summary(after).filter((line) => !line.includes('HDFC'))).toEqual(summary(before).filter((line) => !line.includes('HDFC')));
    expect(after.filter((event) => event.title.includes('HDFC')).map((event) => event.day)).toEqual(['2027-01-05']);
  });
});

describe('whether the calendar shows a card’s due (the import says so before it is recorded)', () => {
  const shown = (dueOn: string, today: string, later: string | null = null) => cardDueShown({ statementOn: day('2026-11-17'), dueOn: day(dueOn) }, later === null ? null : day(later), day(today));

  it('is shown from now until a week after its date', () => {
    expect(shown('2026-12-05', '2026-11-29')).toBe(true);
    expect(shown('2026-12-05', '2026-12-05')).toBe(true);
    expect(shown('2026-12-05', '2026-12-12')).toBe(true);
    expect(shown('2026-12-05', '2026-12-13')).toBe(false);
  });

  it('is not shown once a later statement of the card is recorded, whatever its date', () => {
    expect(shown('2026-12-05', '2026-11-29', '2026-12-17')).toBe(false);
    expect(shown('2026-12-05', '2026-11-29', '2026-11-17')).toBe(true);
  });

  it('agrees with the events the calendar draws: shown exactly when there is an event', () => {
    for (const today of ['2026-11-29', '2026-12-05', '2026-12-12', '2026-12-13', '2027-01-20']) {
      const events = read({ cardDues: [cardDue()] }, today, today, '2027-03-31');
      expect(events.length > 0, `on ${today}`).toBe(cardDueShown({ statementOn: day('2026-11-17'), dueOn: day('2026-12-05') }, null, day(today)));
    }
  });
});

describe('a loan’s due day (calendar.md section 9, question 4)', () => {
  const monthly = (over: Partial<LoanSource> = {}, today = '2026-11-29', to = '2027-02-28') => read({ loans: [loan(over)] }, today, today, to);

  it('is an event on its day of each month ahead, with the instalment in the loan’s own currency and no overdue', () => {
    const events = monthly();
    expect(events.map((event) => event.day)).toEqual(['2026-12-05', '2027-01-05', '2027-02-05']);
    expect(events[0]).toMatchObject({ kind: 'payment', title: 'Home loan', overdue: false, daysAway: 6, source: { kind: 'loan', id: 'l1' } });
    expect(events[0]?.amount).toEqual(inr(4_500_000));
  });

  it('is today’s own if today is the day, and shows no day of this month that has already gone by', () => {
    expect(monthly({ dueDay: 29 }).map((event) => event.day)[0]).toBe('2026-11-29');
    expect(monthly({ dueDay: 28 }).map((event) => event.day)[0]).toBe('2026-12-28');
  });

  it('falls on the last day of a month too short for it', () => {
    expect(monthly({ dueDay: 31 }).map((event) => event.day)).toEqual(['2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28']);
    expect(monthly({ dueDay: 30 }, '2028-02-01', '2028-03-31').map((event) => event.day)).toEqual(['2028-02-29', '2028-03-30']);
  });

  it('keeps an event inside the window only', () => {
    expect(read({ loans: [loan()] }, '2026-11-29', '2027-01-01', '2027-01-31').map((event) => event.day)).toEqual(['2027-01-05']);
  });

  it('has no amount where the loan has no instalment, and is still an event', () => {
    const events = monthly({ amount: null });
    expect(events).toHaveLength(3);
    expect(events[0]?.amount).toBeNull();
  });

  it('CAL-I3 — has no event for a loan with no due day, and none for one paid by any cadence but monthly, whose month is not recorded', () => {
    expect(monthly({ dueDay: null })).toEqual([]);
    for (const cadence of ['quarterly', 'half_yearly', 'yearly'] as const) expect(monthly({ cadence })).toEqual([]);
  });

  it('CAL-I3 — has no event for a day outside 1 to 31, which is not guessed at', () => {
    expect(monthly({ dueDay: 0 })).toEqual([]);
    expect(monthly({ dueDay: 32 })).toEqual([]);
    expect(monthly({ dueDay: 5.5 })).toEqual([]);
  });

  it('CAL-I6 — has no event for a closed loan', () => {
    expect(monthly({ isClosed: true })).toEqual([]);
  });

  it('CAL-I4 — is the viewer’s to see only if the loan is: another member’s personal loan is left out', () => {
    expect(monthly({ memberId: 'other', visibility: 'personal' })).toEqual([]);
    expect(monthly({ memberId: 'other', visibility: 'household' })).toHaveLength(3);
  });

  it('CAL-I1 — is derived: moving the due day moves the event, and nothing is kept', () => {
    expect(monthly({ dueDay: 12 })[0]?.day).toBe('2026-12-12');
  });
});

describe('a deposit that renews itself', () => {
  it('says so on its maturity, so its date is not read as money coming in', () => {
    const matures = (autoRenew: boolean) => read({ fixedIncome: [holding(deposit({ maturity: day('2026-12-10'), autoRenew }))] }).find((event) => event.kind === 'matures');
    expect(matures(true)?.renewsItself).toBe(true);
    expect(matures(false)?.renewsItself).toBeUndefined();
  });
});

describe('a scheme’s maturity (calendar.md section 9, question 7; PPF first)', () => {
  const at = (over: Partial<SchemeSource> = {}, today = '2031-02-10', to = '2031-06-30') => read({ schemes: [scheme(over)] }, today, today, to);

  it('is an event on the day it matures, with no amount: the balance then needs rates not yet notified', () => {
    const events = at();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ day: '2031-03-31', kind: 'matures', title: 'PPF (SBI)', overdue: false, daysAway: 49, source: { kind: 'holding', id: 'p1' } });
    expect(events[0]?.amount).toBeNull();
  });

  it('is in the window only, and is not shown once it has passed, since an account can be extended and nothing says it was not', () => {
    expect(at({}, '2031-02-10', '2031-03-30')).toEqual([]);
    expect(at({}, '2031-04-01', '2031-09-30')).toEqual([]);
  });

  it('CAL-I3 — has none for an account with no opening day, which is not guessed', () => {
    expect(at({ maturesOn: null })).toEqual([]);
  });

  it('CAL-I6 — has none for an archived account', () => {
    expect(at({ isArchived: true })).toEqual([]);
  });

  it('CAL-I4 — is the viewer’s to see only if the account is: another member’s personal account is left out', () => {
    expect(at({ memberId: 'other', visibility: 'personal' })).toEqual([]);
    expect(at({ memberId: 'other', visibility: 'household' })).toHaveLength(1);
  });

  it('CAL-I1 — is derived: a different date moves the event, and nothing is kept', () => {
    expect(at({ maturesOn: day('2031-04-15') })[0]?.day).toBe('2031-04-15');
  });
});
