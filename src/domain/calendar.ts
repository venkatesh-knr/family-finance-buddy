/**
 * What falls due, and when (docs/design/calendar.md; decided by the owner on 29 November 2026; docs/build-plan.md step 8).
 *
 * A **view**: no table, no write. Every event is worked out from a record that already exists, on the day it is read, so a renewal moved on a policy moves on the calendar and nothing can
 * disagree with its source (CAL-I1). Pure: the sources are given, already read through the repository, and today is given (CAL-I2), so nothing here reads a clock or a database.
 *
 * Dates are calendar days in IST. An amount is the source's own figure in its own currency, never one worked out for the calendar, and no day has a total (CAL-I5). A date that is missing is
 * not guessed (CAL-I3), and a source that is closed, lapsed, archived, paused or paid out has none (CAL-I6).
 *
 * **Overdue** (section 7): an event whose day has passed and whose source has not moved on, which is a renewal date not advanced, a recurring rule that has not posted, a deposit past its
 * maturity and not paid out. It stays until the source moves, whatever the window starts at, since a renewal that quietly drops off a list when its date passes is the failure the calendar
 * exists to prevent. A past occurrence that is only derived (a monthly premium, a later turn of a rule) is not shown: nothing says it is unpaid.
 */

import { addDays, daysBetween, type IsoDate } from '../lib/dates.ts';
import type { Money } from '../lib/money.ts';
import { addMonths } from './accrual.ts';
import type { Cadence } from './annual-expense.ts';
import { fixedIncomeView, type FixedIncomePosition } from './fixed-income.ts';

export type EventKind = 'matures' | 'coupon' | 'policy' | 'payment' | 'expected';

/** What the calendar opens when an event is pressed. */
export interface EventSource {
  readonly kind: 'holding' | 'policy' | 'recurring_rule' | 'income_rule' | 'card' | 'loan';
  readonly id: string;
}

export interface CalendarEvent {
  readonly day: IsoDate;
  readonly kind: EventKind;
  /** The source's own name. */
  readonly title: string;
  /** The source's own figure in its own currency; null where it has none. */
  readonly amount: Money | null;
  /** The day has passed and the source has not moved on. */
  readonly overdue: boolean;
  /** Days from today to the event: negative once it is overdue. */
  readonly daysAway: number;
  readonly source: EventSource;
  /** Whose it is, for the Mine and Household scope; null where the source has no member. */
  readonly memberId: string | null;
  /** A policy's premium that is also its renewal. Only on a policy's event. */
  readonly renews?: boolean;
  /** A deposit's maturity that is an assumed renewal of the bank's, not a term the bank has made. */
  readonly projected?: boolean;
  /** A deposit set to renew itself: at this maturity the money stays in the deposit. */
  readonly renewsItself?: boolean;
}

interface Owned {
  readonly id: string;
  readonly title: string;
  readonly memberId: string | null;
  readonly visibility: 'household' | 'personal';
}

export interface FixedIncomeSource extends Owned {
  readonly position: FixedIncomePosition;
  readonly isArchived: boolean;
  /** A deposit or bond whose maturity has been paid out: the source has moved on. */
  readonly paidOut: boolean;
}

export interface PolicySource extends Owned {
  readonly premium: Money | null;
  readonly cadence: Cadence;
  /** The next renewal. A policy with none has no event. */
  readonly renewalOn: IsoDate | null;
  /** The day the last premium falls due, for a policy paid over a limited term. */
  readonly premiumsEndOn: IsoDate | null;
  readonly isLapsed: boolean;
}

/** A recurring expense or an income rule: they carry the same dates. */
export interface RuleSource extends Owned {
  readonly amount: Money;
  readonly cadence: Cadence;
  /** The next day it falls due and has not been posted. */
  readonly nextDue: IsoDate;
  readonly status: 'active' | 'paused' | 'archived';
}

/**
 * What a card statement asks for (`card_payment_due`): the statement it is of and the day it is due. The source is a card, so `id` and `title` are the card's and several statements of one card
 * may be given: only the latest statement's is an event, since a later statement supersedes an earlier (section 9, question 5).
 */
export interface CardDueSource extends Owned {
  readonly isArchived: boolean;
  readonly statementOn: IsoDate;
  readonly dueOn: IsoDate;
  /** What the statement says is due, in the card's own currency. */
  readonly amount: Money;
}

/**
 * A loan's instalment (`liability.due_day`). Only a monthly loan has events: a quarterly, half-yearly or yearly one would need the month its day falls in, which is not recorded and is not guessed
 * (CAL-I3). A loan has no record of an instalment being paid, so a day that has passed is not overdue and a past one is not shown.
 */
export interface LoanSource extends Owned {
  /** The instalment, in the loan's own currency; null where the loan has none recorded. */
  readonly amount: Money | null;
  readonly cadence: Cadence;
  /** The day of the month the instalment leaves, 1 to 31; in a month with fewer days it is the last day. Null where nobody has said. */
  readonly dueDay: number | null;
  readonly isClosed: boolean;
}

/**
 * A scheme's maturity: PPF's fifteenth financial year (`ppfMaturity`), and others as they gain a date (calendar.md section 9, question 7). The source is the holding, so a row opens it. The event has no
 * amount: what the account is worth on the day needs rates not yet notified, and the calendar does not guess one (CAL-I3). A maturity that has passed is not shown, since an account can be extended
 * and nothing says it was not.
 */
export interface SchemeSource extends Owned {
  readonly isArchived: boolean;
  /** The day it matures; null where there is no opening day to work it from. */
  readonly maturesOn: IsoDate | null;
}

export interface CalendarSources {
  readonly fixedIncome: readonly FixedIncomeSource[];
  readonly policies: readonly PolicySource[];
  readonly expenseRules: readonly RuleSource[];
  readonly incomeRules: readonly RuleSource[];
  readonly cardDues: readonly CardDueSource[];
  readonly loans: readonly LoanSource[];
  readonly schemes: readonly SchemeSource[];
}

const MONTHS: Record<Cadence, number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
const KIND_ORDER: Record<EventKind, number> = { coupon: 0, matures: 1, policy: 2, payment: 3, expected: 4 };
/** How long after its due date a card's payment still says *Check:*. A statement is the only thing that says the bill was paid, so a due that passed is called out for a week and then let go (the maintainer, 4 December 2026). */
export const CARD_DUE_GRACE_DAYS = 7;
/**
 * Whether the calendar shows a card's payment due: it is the card's latest statement's (no later statement is recorded) and no more than a week past its date. The statement import says so
 * before it records a due, so a person is never told a date will be on the calendar that the calendar will not show.
 */
export function cardDueShown(due: { readonly statementOn: IsoDate; readonly dueOn: IsoDate }, laterStatementOn: IsoDate | null, today: IsoDate): boolean {
  if (laterStatementOn !== null && laterStatementOn > due.statementOn) return false;
  return daysBetween(due.dueOn, today) <= CARD_DUE_GRACE_DAYS;
}

/** A guard against a window of centuries: no source steps more often than monthly, so this is far beyond any real window. */
const MAX_STEPS = 1200;
/** How far back from a renewal date a premium is looked for: ten years of monthly ones, which keeps every date a four-digit year. */
const BACK_STEPS = 120;

/**
 * The events in a window, soonest first. `from` and `to` are IST days, both included; overdue events are included whatever `from` is. `viewer` is who is looking: the repository already
 * narrows what each source returns to what the viewer may read, and a personal source that is another member's is left out here as well, so a calendar is never wider than its viewer.
 */
export function calendarEvents(input: {
  readonly today: IsoDate;
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly sources: CalendarSources;
  readonly viewer: { readonly memberId: string };
}): CalendarEvent[] {
  const { today, from, to, sources, viewer } = input;
  const events: CalendarEvent[] = [];

  const visible = (source: Owned): boolean => source.visibility === 'household' || source.memberId === viewer.memberId;
  const inWindow = (on: IsoDate): boolean => on >= from && on <= to;
  const push = (event: Omit<CalendarEvent, 'overdue' | 'daysAway'>): void => {
    const daysAway = daysBetween(today, event.day);
    events.push({ ...event, overdue: daysAway < 0, daysAway });
  };

  for (const source of sources.fixedIncome) {
    if (!visible(source) || source.isArchived || source.paidOut) continue;
    const view = fixedIncomeView(source.position, today);
    if (!view.ok) continue;
    const origin = { source: { kind: 'holding' as const, id: source.id }, memberId: source.memberId, title: source.title };

    if (view.kind === 'deposit') {
      if (view.matured) {
        // The last term ended and nobody has said it was paid out.
        const last = [source.position.maturity, ...source.position.renewals.map((renewal) => renewal.maturity)].sort().pop() as IsoDate;
        push({ ...origin, day: last, kind: 'matures', amount: view.maturityValue });
      } else if (view.nextMaturity !== null && inWindow(view.nextMaturity)) {
        push({ ...origin, day: view.nextMaturity, kind: 'matures', amount: view.maturityValue, ...(view.projected ? { projected: true } : {}), ...(source.position.autoRenew ? { renewsItself: true } : {}) });
      }
      continue;
    }

    // A bond.
    if (view.matured) {
      push({ ...origin, day: source.position.maturity, kind: 'matures', amount: view.maturityValue });
      continue;
    }
    if (view.repay === 'payout' && view.couponAmount !== null && source.position.couponFrequency !== null) {
      const step = MONTHS[source.position.couponFrequency];
      for (let k = 1; k <= MAX_STEPS; k += 1) {
        const on = addMonths(source.position.start, k * step);
        if (on > source.position.maturity || on > to) break;
        if (on >= today && inWindow(on)) push({ ...origin, day: on, kind: 'coupon', amount: view.couponAmount });
      }
    }
    if (inWindow(source.position.maturity)) push({ ...origin, day: source.position.maturity, kind: 'matures', amount: view.maturityValue });
  }

  for (const source of sources.policies) {
    if (!visible(source) || source.isLapsed || source.renewalOn === null) continue;
    const step = MONTHS[source.cadence];
    const origin = { source: { kind: 'policy' as const, id: source.id }, memberId: source.memberId, title: source.title, amount: source.premium };
    // The premiums by the cadence either side of the renewal date: a monthly policy that renews in March has a premium each month before it.
    for (let k = -BACK_STEPS; k <= MAX_STEPS; k += 1) {
      const on = addMonths(source.renewalOn, k * step);
      if (on > to || (source.premiumsEndOn !== null && on > source.premiumsEndOn)) break;
      const renews = (k * step) % 12 === 0;
      // The renewal date as recorded is shown even once it has passed; a derived premium before today is not.
      if (k === 0 ? on < today || inWindow(on) : on >= today && inWindow(on)) push({ ...origin, day: on, kind: 'policy', renews });
    }
  }

  // A card's payment due: the latest statement of each card, called out for a week once its day has passed and then no longer shown.
  const latest = new Map<string, CardDueSource>();
  for (const source of sources.cardDues) {
    const held = latest.get(source.id);
    if (held === undefined || source.statementOn > held.statementOn) latest.set(source.id, source);
  }
  for (const source of latest.values()) {
    if (!visible(source) || source.isArchived) continue;
    if (!cardDueShown(source, null, today) || (source.dueOn >= today && !inWindow(source.dueOn))) continue;
    push({ source: { kind: 'card', id: source.id }, memberId: source.memberId, title: source.title, amount: source.amount, kind: 'payment', day: source.dueOn });
  }

  for (const source of sources.schemes) {
    if (!visible(source) || source.isArchived || source.maturesOn === null) continue;
    if (source.maturesOn >= today && inWindow(source.maturesOn)) {
      push({ source: { kind: 'holding', id: source.id }, memberId: source.memberId, title: source.title, amount: null, kind: 'matures', day: source.maturesOn });
    }
  }

  // A loan's instalment: its day of each month, from today's month on, and none that has already gone by.
  for (const source of sources.loans) {
    if (!visible(source) || source.isClosed || source.cadence !== 'monthly') continue;
    const dueDay = source.dueDay;
    if (dueDay === null || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) continue;
    const firstOfThisMonth = `${today.slice(0, 7)}-01` as IsoDate;
    for (let k = 0; k <= MAX_STEPS; k += 1) {
      const first = addMonths(firstOfThisMonth, k);
      if (first > to) break;
      const last = Number(addDays(addMonths(first, 1), -1).slice(8, 10));
      const on = `${first.slice(0, 8)}${String(Math.min(dueDay, last)).padStart(2, '0')}` as IsoDate;
      if (on >= today && inWindow(on)) {
        push({ source: { kind: 'loan', id: source.id }, memberId: source.memberId, title: source.title, amount: source.amount, kind: 'payment', day: on });
      }
    }
  }

  const rules = (list: readonly RuleSource[], kind: 'payment' | 'expected', sourceKind: 'recurring_rule' | 'income_rule'): void => {
    for (const source of list) {
      if (!visible(source) || source.status !== 'active') continue;
      const step = MONTHS[source.cadence];
      const origin = { source: { kind: sourceKind, id: source.id }, memberId: source.memberId, title: source.title, amount: source.amount, kind };
      for (let k = 0; k <= MAX_STEPS; k += 1) {
        const on = addMonths(source.nextDue, k * step);
        if (on > to) break;
        if (k === 0 ? on < today || inWindow(on) : on >= today && inWindow(on)) push({ ...origin, day: on });
      }
    }
  };
  rules(sources.expenseRules, 'payment', 'recurring_rule');
  rules(sources.incomeRules, 'expected', 'income_rule');

  return events.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0)));
}

/** The first day of the window a calendar shows by default (today), and the last: the end of the third month counting this one. */
export function defaultWindow(today: IsoDate, extraMonths = 0): { readonly from: IsoDate; readonly to: IsoDate } {
  const months = 3 + extraMonths;
  const first = `${today.slice(0, 7)}-01` as IsoDate;
  return { from: today, to: addDays(addMonths(first, months), -1) };
}
