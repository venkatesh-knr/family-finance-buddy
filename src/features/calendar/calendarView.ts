/**
 * What the Calendar says about its events, in words and in groups (docs/design/calendar.md section 6; the Calendar boards).
 *
 * Pure. `calendarEvents` returns the events and no sentence; every sentence the agenda and the Overview's *Coming up* show is written
 * here, so both say the same thing and a test can hold it. Dates are IST calendar days given in, and nothing reads a clock.
 */

import type { CalendarEvent, EventKind } from '../../domain/calendar.ts';
import { addDays, formatShortDate, type IsoDate } from '../../lib/dates.ts';
import { money, type Money } from '../../lib/money.ts';
import type { AppScreen } from '../../domain/access.ts';

/** The chips, in the order the board draws them. */
export type KindFilter = 'all' | EventKind;

export const KIND_FILTERS: readonly { readonly id: KindFilter; readonly label: string; readonly only: string }[] = [
  { id: 'all', label: 'All', only: '' },
  { id: 'matures', label: 'Matures', only: 'maturities' },
  { id: 'coupon', label: 'Coupons', only: 'coupons' },
  { id: 'policy', label: 'Renewals', only: 'renewals' },
  { id: 'payment', label: 'Payments due', only: 'payments due' },
  { id: 'expected', label: 'Money expected', only: 'money expected' },
];

/** The word a row says for what it is: a mark and a colour carry it as well, never alone. */
export function kindWord(event: Pick<CalendarEvent, 'kind' | 'renews'>): string {
  switch (event.kind) {
    case 'matures':
      return 'Matures';
    case 'coupon':
      return 'Coupon';
    case 'policy':
      // One event, the premium; it says Renews where it is the renewal (the owner, 29 November 2026, question 8).
      return event.renews === true ? 'Renews' : 'Premium due';
    case 'payment':
      return 'Payment due';
    case 'expected':
      return 'Money expected';
  }
}

/** Which tile a row wears: an asset's own where the event is one, and a plain arrow for money going out or coming in. */
export type EventTile = 'deposit' | 'bond' | 'retirement' | 'insurance' | 'payment' | 'expected';

export function eventTile(event: Pick<CalendarEvent, 'kind' | 'source'>, holdingKindIsBond: boolean, holdingIsRetirement = false): EventTile {
  switch (event.kind) {
    case 'matures':
      if (holdingIsRetirement) return 'retirement';
      return holdingKindIsBond ? 'bond' : 'deposit';
    case 'coupon':
      return 'bond';
    case 'policy':
      return 'insurance';
    case 'payment':
      return 'payment';
    case 'expected':
      return 'expected';
  }
}

/** How far away it is, in the one way a date is said on every screen: today, tomorrow, in 3 days; and 3 days ago once it has passed. */
export function whenPhrase(daysAway: number): string {
  if (daysAway === 0) return 'today';
  if (daysAway === 1) return 'tomorrow';
  if (daysAway > 1) return `in ${String(daysAway)} days`;
  return `${String(-daysAway)} ${daysAway === -1 ? 'day' : 'days'} ago`;
}

const WEEKDAY = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'long' });
const MONTH = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long' });

export function weekdayName(day: IsoDate): string {
  return WEEKDAY.format(new Date(`${day}T00:00:00Z`));
}

/** "Thursday 19 Nov", and "Today, Monday 16 Nov" for today. */
export function dayTitle(day: IsoDate, today: IsoDate): string {
  const title = `${weekdayName(day)} ${formatShortDate(day)}`;
  return day === today ? `Today, ${title}` : title;
}

/** "16 to 22 Nov", or "27 Nov to 3 Dec" across a month end. */
export function rangeText(from: IsoDate, to: IsoDate): string {
  if (from.slice(0, 7) === to.slice(0, 7)) return `${String(Number(from.slice(8)))} to ${formatShortDate(to)}`;
  return `${formatShortDate(from)} to ${formatShortDate(to)}`;
}

export function monthName(day: IsoDate): string {
  return MONTH.format(new Date(`${day}T00:00:00Z`));
}

export interface DayPanel {
  readonly day: IsoDate;
  readonly title: string;
  readonly events: readonly CalendarEvent[];
}

export interface AgendaSection {
  readonly id: string;
  readonly heading: string;
  /** What follows the heading in lighter type: the week's dates. */
  readonly note: string | null;
  readonly days: readonly DayPanel[];
}

/** A week is today and the six days after it. */
export const WEEK_DAYS = 7;

/**
 * The events under their headings: Overdue, This week, Later this month, then each month, each a list of day panels. A heading with no
 * events is not drawn. The events are as `calendarEvents` returns them, soonest first.
 */
export function agenda(events: readonly CalendarEvent[], today: IsoDate): readonly AgendaSection[] {
  const weekEnd = addDays(today, WEEK_DAYS - 1);
  const month = today.slice(0, 7);

  const panels = (list: readonly CalendarEvent[]): DayPanel[] => {
    const days: { day: IsoDate; events: CalendarEvent[] }[] = [];
    for (const event of list) {
      const last = days[days.length - 1];
      if (last !== undefined && last.day === event.day) last.events.push(event);
      else days.push({ day: event.day, events: [event] });
    }
    return days.map((entry) => ({ day: entry.day, title: dayTitle(entry.day, today), events: entry.events }));
  };

  const sections: AgendaSection[] = [];
  const overdue = events.filter((event) => event.overdue);
  if (overdue.length > 0) sections.push({ id: 'overdue', heading: 'Overdue', note: null, days: panels(overdue) });

  const upcoming = events.filter((event) => !event.overdue);
  const week = upcoming.filter((event) => event.day <= weekEnd);
  if (week.length > 0) sections.push({ id: 'week', heading: 'This week', note: `· ${rangeText(today, weekEnd)}`, days: panels(week) });

  // Everything after the week, a month at a time; the month it is now is "Later this month".
  const later = upcoming.filter((event) => event.day > weekEnd);
  const months: string[] = [];
  for (const event of later) {
    const key = event.day.slice(0, 7);
    if (!months.includes(key)) months.push(key);
  }
  for (const key of months) {
    const inMonth = later.filter((event) => event.day.slice(0, 7) === key);
    sections.push({
      id: key,
      heading: key === month ? 'Later this month' : monthName(`${key}-01`),
      note: null,
      days: panels(inMonth),
    });
  }
  return sections;
}

/** One side of the next seven days: how many, what they come to in the household's currency, and each other currency on its own. */
export interface WeekSide {
  readonly count: number;
  readonly base: Money;
  readonly others: readonly Money[];
}

export interface WeekAhead {
  readonly toPay: WeekSide;
  readonly expected: WeekSide;
  /** Every overdue event given, however old: none of them is in either side. */
  readonly overdue: number;
  /** Expected less to pay, in the household's currency only (CAL-I5). */
  readonly net: Money;
  /** Events in either side that carry no figure, so the totals leave them out. */
  readonly withoutAmount: number;
}

/**
 * The strip over the agenda (the CalendarSummaryReminders board): today and the six days after it, the same days as *This week*. Premiums and
 * payments are to pay; expected money, coupons and maturities are expected. A deposit that renews, by assumption or by its own setting, brings no money, so it is neither.
 */
export function weekAhead(events: readonly CalendarEvent[], baseCurrency: string): WeekAhead {
  const week = events.filter((event) => !event.overdue && event.daysAway < WEEK_DAYS);
  const side = (list: readonly CalendarEvent[]): WeekSide => {
    const totals = new Map<string, bigint>();
    for (const { amount } of list) {
      if (amount !== null) totals.set(amount.currency, (totals.get(amount.currency) ?? 0n) + amount.minor);
    }
    return {
      count: list.length,
      base: money(totals.get(baseCurrency) ?? 0n, baseCurrency),
      others: [...totals].filter(([currency]) => currency !== baseCurrency).map(([currency, minor]) => money(minor, currency)),
    };
  };
  const out = week.filter((event) => event.kind === 'payment' || event.kind === 'policy');
  const into = week.filter((event) => event.kind === 'expected' || event.kind === 'coupon' || (event.kind === 'matures' && event.projected !== true && event.renewsItself !== true));
  const toPay = side(out);
  const expected = side(into);
  return {
    toPay,
    expected,
    overdue: events.filter((event) => event.overdue).length,
    net: money(expected.base.minor - toPay.base.minor, baseCurrency),
    withoutAmount: [...out, ...into].filter((event) => event.amount === null).length,
  };
}

/** The months a longer view adds, as the board says them: "February to April". */
export function monthsText(first: IsoDate, count: number): string {
  const start = monthName(first);
  if (count <= 1) return start;
  const lastMonth = String(((Number(first.slice(5, 7)) - 1 + count - 1) % 12) + 1).padStart(2, '0');
  return `${start} to ${monthName(`2000-${lastMonth}-01`)}`;
}

/** "Nothing is due in the next three months." and, longer, six and nine. */
export function nothingDue(months: number, partial = false): string {
  const words: Record<number, string> = { 3: 'three', 6: 'six', 9: 'nine', 12: 'twelve' };
  // Where some records could not be read, nothing is said about them: it is nothing among the ones that were.
  return `Nothing is due in the next ${words[months] ?? String(months)} months${partial ? ' in the records that could be read' : ''}.`;
}

/** The line a filter leaves above the list, saying what it has left out. */
export function filterLine(filter: KindFilter, hidden: number): string | null {
  if (filter === 'all') return null;
  const only = KIND_FILTERS.find((entry) => entry.id === filter)?.only ?? '';
  const others = hidden === 1 ? '1 other event is hidden' : `${String(hidden)} other events are hidden`;
  return hidden === 0 ? `Showing ${only} only.` : `Showing ${only} only. ${others} by this filter.`;
}

/** What opens when a row is pressed. */
export function sourceScreen(event: Pick<CalendarEvent, 'source'>): { readonly screen: AppScreen; readonly filters: Record<string, string> } {
  switch (event.source.kind) {
    case 'holding':
      return { screen: 'holding', filters: { id: event.source.id } };
    case 'policy':
      return { screen: 'insurance', filters: {} };
    case 'recurring_rule':
      return { screen: 'settings', filters: {} };
    case 'income_rule':
      return { screen: 'money', filters: {} };
    case 'card':
      return { screen: 'accounts', filters: {} };
    case 'loan':
      return { screen: 'fire', filters: { section: 'loans' } };
  }
}

/** How many events the Overview's Coming up shows. */
export const COMING_UP_COUNT = 5;

/**
 * The next few events for the Overview's Coming up: overdue first, then soonest, as `calendarEvents` returns them, within the window the
 * Calendar opens on. The events are given sorted by day, so overdue ones (the earliest days) come first without a second sort.
 */
export function comingUp(events: readonly CalendarEvent[], through: IsoDate, count = COMING_UP_COUNT): readonly CalendarEvent[] {
  return events.filter((event) => event.overdue || event.day <= through).slice(0, count);
}

/**
 * The events in the scope the Mine and Household switch is set to. A source with no member (a floater policy) is the household's, and stays in a
 * personal view as a household debt does. A household of one member has no switch, and both are the same list.
 */
export function inScope(events: readonly CalendarEvent[], mineOnly: boolean, viewerMemberId: string | null): readonly CalendarEvent[] {
  return mineOnly ? events.filter((event) => event.memberId === null || event.memberId === viewerMemberId) : events;
}
