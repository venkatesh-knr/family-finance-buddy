import { describe, expect, it } from 'vitest';
import type { CalendarEvent, EventKind } from '../../domain/calendar.ts';
import { daysBetween } from '../../lib/dates.ts';
import { money } from '../../lib/money.ts';
import { agenda, comingUp, dayTitle, inScope, eventTile, filterLine, kindWord, monthsText, nothingDue, rangeText, sourceScreen, weekAhead, whenPhrase } from './calendarView.ts';

const TODAY = '2026-11-16';

const event = (day: string, over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  day,
  kind: 'payment' as EventKind,
  title: 'Rent',
  amount: money(3_200_000n, 'INR'),
  overdue: day < TODAY,
  daysAway: daysBetween(TODAY, day),
  source: { kind: 'recurring_rule', id: 'r1' },
  memberId: 'm1',
  ...over,
});

describe('the words a row says', () => {
  it('says how far away it is the one way a date is said', () => {
    expect([0, 1, 3, 31].map(whenPhrase)).toEqual(['today', 'tomorrow', 'in 3 days', 'in 31 days']);
  });

  it('says how long ago an overdue one was, in the singular for one day', () => {
    expect([-1, -3].map(whenPhrase)).toEqual(['1 day ago', '3 days ago']);
  });

  it('says Renews where a premium is the renewal and Premium due where it is not (the owner, question 8)', () => {
    expect(kindWord({ kind: 'policy', renews: true })).toBe('Renews');
    expect(kindWord({ kind: 'policy', renews: false })).toBe('Premium due');
    expect(['matures', 'coupon', 'payment', 'expected'].map((kind) => kindWord({ kind: kind as EventKind }))).toEqual([
      'Matures',
      'Coupon',
      'Payment due',
      'Money expected',
    ]);
  });

  it('titles a day with its weekday, and today with Today', () => {
    expect(dayTitle('2026-11-19', TODAY)).toBe('Thursday 19 Nov');
    expect(dayTitle(TODAY, TODAY)).toBe('Today, Monday 16 Nov');
  });

  it('says a week’s dates in one month and across two', () => {
    expect(rangeText('2026-11-16', '2026-11-22')).toBe('16 to 22 Nov');
    expect(rangeText('2026-11-27', '2026-12-03')).toBe('27 Nov to 3 Dec');
  });

  it('names the months Show more adds', () => {
    expect(monthsText('2027-02-01', 3)).toBe('February to April');
    expect(monthsText('2026-11-01', 3)).toBe('November to January');
  });

  it('says nothing is due for the months it looked', () => {
    expect([3, 6, 9].map((months) => nothingDue(months))).toEqual(['Nothing is due in the next three months.', 'Nothing is due in the next six months.', 'Nothing is due in the next nine months.']);
  });

  it('says nothing is due only among the records that could be read where some could not', () => {
    expect(nothingDue(3, true)).toBe('Nothing is due in the next three months in the records that could be read.');
  });

  it('says what a filter leaves out, and nothing under All', () => {
    expect(filterLine('all', 0)).toBeNull();
    expect(filterLine('matures', 11)).toBe('Showing maturities only. 11 other events are hidden by this filter.');
    expect(filterLine('matures', 1)).toBe('Showing maturities only. 1 other event is hidden by this filter.');
    expect(filterLine('payment', 0)).toBe('Showing payments due only.');
  });
});

describe('the tiles and where a row goes', () => {
  it('wears a deposit’s tile for a deposit’s maturity and a bond’s for a bond’s and its coupon', () => {
    expect(eventTile({ kind: 'matures', source: { kind: 'holding', id: 'd1' } }, false)).toBe('deposit');
    expect(eventTile({ kind: 'matures', source: { kind: 'holding', id: 'b1' } }, true)).toBe('bond');
    // A PPF is a retirement holding and wears the retirement tile, not the deposit's (icons.md section 9: the tile of the record it came from).
    expect(eventTile({ kind: 'matures', source: { kind: 'holding', id: 'p1' } }, false, true)).toBe('retirement');
    expect(eventTile({ kind: 'coupon', source: { kind: 'holding', id: 'b1' } }, true)).toBe('bond');
    expect(eventTile({ kind: 'policy', source: { kind: 'policy', id: 'p1' } }, false)).toBe('insurance');
    expect(eventTile({ kind: 'payment', source: { kind: 'recurring_rule', id: 'r1' } }, false)).toBe('payment');
    expect(eventTile({ kind: 'expected', source: { kind: 'income_rule', id: 'i1' } }, false)).toBe('expected');
  });

  it('opens the record the event came from', () => {
    expect(sourceScreen({ source: { kind: 'holding', id: 'd1' } })).toEqual({ screen: 'holding', filters: { id: 'd1' } });
    expect(sourceScreen({ source: { kind: 'policy', id: 'p1' } }).screen).toBe('insurance');
    expect(sourceScreen({ source: { kind: 'recurring_rule', id: 'r1' } }).screen).toBe('settings');
    expect(sourceScreen({ source: { kind: 'card', id: 'c1' } }).screen).toBe('accounts');
    expect(sourceScreen({ source: { kind: 'loan', id: 'l1' } })).toEqual({ screen: 'fire', filters: { section: 'loans' } });
    expect(sourceScreen({ source: { kind: 'income_rule', id: 'i1' } }).screen).toBe('money');
  });
});

describe('the agenda for a given today (Monday 16 November 2026)', () => {
  const events = [
    event('2026-11-13', { kind: 'policy', title: 'HDFC Life term plan', renews: true, source: { kind: 'policy', id: 'p1' } }),
    event('2026-11-16', { title: 'Mobile and broadband' }),
    event('2026-11-17'),
    event('2026-11-19', { kind: 'coupon', title: 'GOI bond coupon' }),
    event('2026-11-19', { title: 'Vanguard S&P 500 SIP', amount: money(20_000n, 'USD') }),
    event('2026-11-30', { kind: 'expected', title: 'Salary' }),
    event('2026-12-05', { kind: 'matures', title: 'SBI FD 2' }),
    event('2027-01-17'),
  ];
  const sections = agenda(events, TODAY);

  it('puts each event under the heading for its stretch, in this order', () => {
    expect(sections.map((section) => section.heading)).toEqual(['Overdue', 'This week', 'Later this month', 'December', 'January']);
    expect(sections[1]?.note).toBe('· 16 to 22 Nov');
  });

  it('titles each day panel, with Today for today', () => {
    expect(sections.map((section) => section.days.map((day) => day.title))).toEqual([
      ['Friday 13 Nov'],
      ['Today, Monday 16 Nov', 'Tuesday 17 Nov', 'Thursday 19 Nov'],
      ['Monday 30 Nov'],
      ['Saturday 5 Dec'],
      ['Sunday 17 Jan'],
    ]);
  });

  it('CAL-I5 — shows a day’s rupee and dollar events each on its own row, and gives the day no total', () => {
    const thursday = sections[1]?.days[2];
    expect(thursday?.events.map((entry) => entry.amount?.currency)).toEqual(['INR', 'USD']);
    expect(Object.keys(thursday ?? {}).sort()).toEqual(['day', 'events', 'title']);
  });

  it('leaves out a heading with nothing under it', () => {
    expect(agenda([event('2026-11-17')], TODAY).map((section) => section.heading)).toEqual(['This week']);
    expect(agenda([], TODAY)).toEqual([]);
  });

  it('runs a week across a month end, and names the rest of that month by its name and not Later this month', () => {
    const late = '2026-11-27';
    const list = agenda([event('2026-11-30'), event('2026-12-02'), event('2026-12-10'), event('2027-01-05')].map((entry) => ({ ...entry, overdue: false, daysAway: daysBetween(late, entry.day) })), late);
    expect(list.map((section) => section.heading)).toEqual(['This week', 'December', 'January']);
    expect(list[0]?.note).toBe('· 27 Nov to 3 Dec');
    expect(list[0]?.days.map((day) => day.day)).toEqual(['2026-11-30', '2026-12-02']);
  });
});

describe('Coming up on the Overview', () => {
  const list = [
    event('2026-11-13', { title: 'Overdue one' }),
    event('2026-11-16', { title: 'Today' }),
    event('2026-11-17'),
    event('2026-11-19'),
    event('2026-11-30'),
    event('2026-12-05'),
    event('2027-03-01'),
  ];

  it('is the next five, overdue first', () => {
    const next = comingUp(list, '2027-01-31');
    expect(next).toHaveLength(5);
    expect(next.map((entry) => entry.day)).toEqual(['2026-11-13', '2026-11-16', '2026-11-17', '2026-11-19', '2026-11-30']);
    expect(next[0]?.overdue).toBe(true);
  });

  it('keeps to the window the Calendar opens on, but never drops an overdue event for it', () => {
    expect(comingUp(list, '2026-11-17').map((entry) => entry.day)).toEqual(['2026-11-13', '2026-11-16', '2026-11-17']);
    expect(comingUp([event('2026-11-01')], '2026-11-16')).toHaveLength(1);
  });

  it('is shorter than five where there are fewer, and empty where there are none', () => {
    expect(comingUp(list.slice(0, 2), '2027-01-31')).toHaveLength(2);
    expect(comingUp([], '2027-01-31')).toEqual([]);
  });
});

describe('the scope an event list is read in', () => {
  const mine = event('2026-11-17', { memberId: 'm1' });
  const theirs = event('2026-11-18', { memberId: 'm2' });
  const household = event('2026-11-19', { memberId: null });

  it('keeps a member’s own and the household’s in Mine, and everything in Household', () => {
    expect(inScope([mine, theirs, household], true, 'm1')).toEqual([mine, household]);
    expect(inScope([mine, theirs, household], false, 'm1')).toEqual([mine, theirs, household]);
  });
});

describe('the next seven days', () => {
  const inr = (minor: bigint) => money(minor, 'INR');
  const events = [
    event('2026-10-27', { kind: 'policy', amount: inr(1_800_000n) }),
    event('2026-11-16', { kind: 'payment', amount: inr(2_200_000n) }),
    event('2026-11-20', { kind: 'policy', amount: inr(3_300_000n) }),
    event('2026-11-22', { kind: 'expected', amount: inr(14_000_000n) }),
    event('2026-11-22', { kind: 'coupon', amount: money(4_000n, 'USD') }),
    event('2026-11-23', { kind: 'payment', amount: inr(999n) }),
  ];

  it('counts today and the six days after it, money out apart from money in, and overdue apart from both', () => {
    const week = weekAhead(events, 'INR');
    expect(week.toPay).toEqual({ count: 2, base: inr(5_500_000n), others: [] });
    expect(week.expected).toEqual({ count: 2, base: inr(14_000_000n), others: [money(4_000n, 'USD')] });
    expect(week.overdue).toBe(1);
  });

  it('nets the household\'s own currency only, and never adds another to it', () => {
    expect(weekAhead(events, 'INR').net).toEqual(inr(8_500_000n));
    expect(weekAhead([event('2026-11-17', { amount: inr(500n) })], 'INR').net).toEqual(inr(-500n));
  });

  it('counts an event with no amount and says how many have none', () => {
    const week = weekAhead([event('2026-11-17', { amount: null })], 'INR');
    expect(week.toPay.count).toBe(1);
    expect(week.withoutAmount).toBe(1);
  });

  it('does not call a renewal money coming in, assumed or set to happen', () => {
    expect(weekAhead([event('2026-11-17', { kind: 'matures', renewsItself: true })], 'INR').expected.count).toBe(0);
    expect(weekAhead([event('2026-11-17', { kind: 'matures', projected: true })], 'INR').expected.count).toBe(0);
    expect(weekAhead([event('2026-11-17', { kind: 'matures' })], 'INR').expected.count).toBe(1);
  });
});
