import { addDays, type IsoDate } from '../../lib/dates.ts';
import type { ParsedStatement } from './common.ts';

/**
 * The payment a card statement asks for, and by when (docs/design/calendar.md sections 2 and 9, question 5): the statement's date, the due date it prints and the total it says is due.
 * A pure function of the parsed statement, and unrelated to the statement's *balance* (`statedBalances`), which only a month end or a statement-date card records: a card that closes
 * at month end still has a payment due, on a statement dated mid-month.
 *
 * Nothing is guessed (CAL-I3). A statement that prints no due date, whose due date is before the statement's or further from it than a card ever allows (a misread year), that has a
 * problem, or that owes nothing, gives nothing, and the calendar then has no event for the card.
 */
export interface CardPaymentDue {
  /** The statement's date: the day the figure is as at, and with the card the thing a later statement supersedes. */
  readonly statementOn: IsoDate;
  readonly dueOn: IsoDate;
  /** What the statement says is due, in the card's own currency. Always above nothing. */
  readonly amountMinor: bigint;
}

/** The most days a card gives between a statement and its due date. The longest in use is in the fifties; a date past this is a date read wrongly. */
export const MOST_DAYS_TO_PAY = 60;

export function cardPaymentDue(statement: ParsedStatement): CardPaymentDue | null {
  if (statement.accountType !== 'card' || statement.problems.length > 0 || statement.card === undefined) return null;
  const statementOn = statement.card.statementDate ?? statement.periodEnd;
  const dueOn = statement.card.paymentDueDate;
  if (statementOn === null || dueOn === null) return null;
  if (dueOn < statementOn || dueOn > addDays(statementOn, MOST_DAYS_TO_PAY)) return null;
  if (statement.card.totalDueMinor <= 0n) return null;
  return { statementOn, dueOn, amountMinor: statement.card.totalDueMinor };
}
