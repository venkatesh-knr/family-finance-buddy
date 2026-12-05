/**
 * The calendar's sources, as the repository returns them (docs/design/calendar.md section 4).
 *
 * `calendarEvents` is given records already read and already narrowed to what the viewer may read; this is the one place they are
 * turned into the shapes it takes. Pure: nothing here reads a clock or a database, so a record that is shaped wrongly is a test and
 * not a surprise on a screen.
 *
 * A deposit or a bond is read from its terms and its renewals as the Holdings screen reads them (`buildPosition`), and one that has
 * paid out is the Holdings screen's own list (`paidOutHoldings`), so the two cannot disagree on which have.
 */

import type { CalendarSources, CardDueSource, FixedIncomeSource, LoanSource, PolicySource, RuleSource, SchemeSource } from '../../domain/calendar.ts';
import { ppfMaturity } from '../../domain/ppf.ts';
import type { Account, CardPaymentDue, FixedIncomeListing, Holding, IncomeRule, InsurancePolicy, Liability, PpfAccount, RecurringRule } from '../../repo/types.ts';
import { buildPosition } from '../holdings/fixedIncomeRows.ts';

export interface CalendarRecords {
  /** Every holding the viewer can read; a deposit or bond is found here by its terms' holding id. */
  readonly holdings: readonly Holding[];
  readonly fixedIncome: FixedIncomeListing;
  /** Holdings whose maturity has been paid out (`paidOutHoldings`). */
  readonly paidOut: ReadonlyMap<string, string>;
  readonly policies: readonly InsurancePolicy[];
  readonly expenseRules: readonly RecurringRule[];
  readonly incomeRules: readonly IncomeRule[];
  /** The accounts the viewer can read, which name a card; a due whose card is not among them is not shown (CAL-I4). */
  readonly accounts: readonly Account[];
  readonly cardDues: readonly CardPaymentDue[];
  /** The loans the viewer can read, as the Plan reads them. */
  readonly liabilities: readonly Liability[];
  /** The PPF accounts the viewer can read, which carry the day each was opened. */
  readonly ppfAccounts: readonly PpfAccount[];
}

/** A card as the household names it: "HDFC Regalia ••1188", with the last four said once. */
const cardTitle = (card: Pick<Account, 'name' | 'last4'>): string =>
  card.last4 === null || card.last4 === '' || card.name.includes(`••${card.last4}`) ? card.name : `${card.name} ••${card.last4}`;

export function calendarSources(records: CalendarRecords): CalendarSources {
  const holdingOf = new Map(records.holdings.map((holding) => [holding.id, holding]));

  const fixedIncome = records.fixedIncome.terms.flatMap((terms): FixedIncomeSource[] => {
    const holding = holdingOf.get(terms.holdingId);
    // Terms with no holding the viewer can read: a personal holding of another member. It is not theirs to see (CAL-I4).
    if (holding === undefined) return [];
    return [
      {
        id: holding.id,
        title: holding.instrument.name,
        memberId: holding.member.id,
        visibility: holding.visibility,
        position: buildPosition(terms, records.fixedIncome.renewals),
        isArchived: holding.isArchived,
        paidOut: records.paidOut.has(holding.id),
      },
    ];
  });

  const policies = records.policies.map(
    (policy): PolicySource => ({
      id: policy.id,
      title: policy.name,
      memberId: policy.memberId,
      // A policy has no private form: the household's, whichever member it names.
      visibility: 'household',
      premium: policy.premium,
      cadence: policy.cadence,
      renewalOn: policy.renewalOn,
      premiumsEndOn: policy.premiumsEndOn,
      isLapsed: policy.isLapsed,
    }),
  );

  const rule = (source: RecurringRule | IncomeRule): RuleSource => ({
    id: source.id,
    title: source.name,
    memberId: source.memberId,
    visibility: source.visibility,
    amount: source.amount,
    cadence: source.cadence,
    nextDue: source.nextDue,
    status: source.status,
  });

  const cardOf = new Map(records.accounts.map((account) => [account.id, account]));
  const cardDues = records.cardDues.flatMap((due): CardDueSource[] => {
    const card = cardOf.get(due.accountId);
    // A due follows its card, and a card the viewer cannot read has no due for them.
    if (card === undefined) return [];
    // A card has no private form: the household's, whichever member holds it.
    return [{ id: card.id, title: cardTitle(card), memberId: card.memberId, visibility: 'household', isArchived: card.isArchived, statementOn: due.statementOn, dueOn: due.dueOn, amount: due.amount }];
  });

  const loans = records.liabilities.flatMap((loan): LoanSource[] => {
    // A card's EMI debt is the card's: its date is the statement's due, and it has no day of its own.
    if (loan.cardAccountId !== undefined && loan.cardAccountId !== null) return [];
    // A loan has no private form: the household's, whichever member it names.
    return [{ id: loan.id, title: loan.name, memberId: loan.memberId, visibility: 'household', amount: loan.instalment, cadence: loan.cadence, dueDay: loan.dueDay ?? null, isClosed: loan.isClosed }];
  });

  const schemes = records.ppfAccounts.flatMap((account): SchemeSource[] => {
    const holding = holdingOf.get(account.holdingId);
    // An account with no holding the viewer can read is a personal holding of another member (CAL-I4); one with no opening day has no maturity, and none is guessed (CAL-I3).
    if (holding === undefined || account.openedOn === null) return [];
    const maturesOn = ppfMaturity(account.openedOn);
    if (maturesOn === null) return [];
    return [{ id: holding.id, title: holding.instrument.name, memberId: holding.member.id, visibility: holding.visibility, isArchived: holding.isArchived, maturesOn }];
  });

  return { fixedIncome, policies, expenseRules: records.expenseRules.map(rule), incomeRules: records.incomeRules.map(rule), cardDues, loans, schemes };
}
