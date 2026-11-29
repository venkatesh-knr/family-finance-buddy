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

import type { CalendarSources, FixedIncomeSource, PolicySource, RuleSource } from '../../domain/calendar.ts';
import type { FixedIncomeListing, Holding, IncomeRule, InsurancePolicy, RecurringRule } from '../../repo/types.ts';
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
}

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

  return { fixedIncome, policies, expenseRules: records.expenseRules.map(rule), incomeRules: records.incomeRules.map(rule) };
}
