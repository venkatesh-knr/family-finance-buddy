import { describe, expect, it } from 'vitest';
import type { ParsedStatement } from './common.ts';
import { cardPaymentDue } from './cardDue.ts';

/**
 * The payment a card statement asks for (docs/design/calendar.md sections 2 and 9, question 5). The date comes from the statement and from nowhere else: a statement that does not
 * print one, prints one that cannot be right, or owes nothing gives the calendar nothing, and nothing is guessed (CAL-I3).
 */

const card = (figures: Partial<NonNullable<ParsedStatement['card']>> = {}, over: Partial<ParsedStatement> = {}): ParsedStatement => ({
  kind: 'icici_card_pdf',
  accountType: 'card',
  last4: '9876',
  periodStart: '2026-09-15',
  periodEnd: '2026-10-14',
  problems: [],
  lines: [],
  card: { statementDate: '2026-10-14', paymentDueDate: '2026-11-01', previousBalanceMinor: 1_000n, totalDueMinor: 35_050n, ...figures },
  ...over,
});

describe('the payment a card statement asks for', () => {
  it('is the statement’s date, its due date and what it says is due, whatever day of the month the statement falls on', () => {
    expect(cardPaymentDue(card())).toEqual({ statementOn: '2026-10-14', dueOn: '2026-11-01', amountMinor: 35_050n });
    expect(cardPaymentDue(card({ statementDate: '2026-10-31', paymentDueDate: '2026-11-18' }))).toEqual({ statementOn: '2026-10-31', dueOn: '2026-11-18', amountMinor: 35_050n });
  });

  it('is dated by the period’s last day when the statement prints no statement date', () => {
    expect(cardPaymentDue(card({ statementDate: null }))).toEqual({ statementOn: '2026-10-14', dueOn: '2026-11-01', amountMinor: 35_050n });
  });

  it('CAL-I3 — is nothing where the statement prints no due date, and nothing is worked out from the statement date', () => {
    expect(cardPaymentDue(card({ paymentDueDate: null }))).toBeNull();
  });

  it('CAL-I3 — is nothing where the statement has no date of its own to hang the due date on', () => {
    expect(cardPaymentDue(card({ statementDate: null }, { periodEnd: null }))).toBeNull();
  });

  it('is nothing where the due date is before the statement’s, or a misread year away from it', () => {
    expect(cardPaymentDue(card({ paymentDueDate: '2026-10-13' }))).toBeNull();
    expect(cardPaymentDue(card({ paymentDueDate: '2027-11-01' }))).toBeNull();
    // Sixty days is the most a card gives; the next day is not a due date.
    expect(cardPaymentDue(card({ statementDate: '2026-10-14', paymentDueDate: '2026-12-13' }))).not.toBeNull();
    expect(cardPaymentDue(card({ statementDate: '2026-10-14', paymentDueDate: '2026-12-14' }))).toBeNull();
  });

  it('is nothing where nothing is owed: a card in credit or at nothing has no payment to make', () => {
    expect(cardPaymentDue(card({ totalDueMinor: 0n }))).toBeNull();
    expect(cardPaymentDue(card({ totalDueMinor: -5_000n }))).toBeNull();
  });

  it('is nothing for a bank statement, or a card statement with a problem, since its figures are then not the statement’s own', () => {
    expect(cardPaymentDue(card({}, { accountType: 'bank' }))).toBeNull();
    expect(cardPaymentDue(card({}, { problems: ['line 4 could not be read'] }))).toBeNull();
    const { card: _omitted, ...without } = card();
    expect(cardPaymentDue(without)).toBeNull();
  });
});
