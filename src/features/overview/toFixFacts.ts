import { STALE_AFTER_DAYS } from '../../domain/networth.ts';
import type { FixFacts } from '../../domain/toFix.ts';
import { daysBetween, type IsoDate } from '../../lib/dates.ts';

/**
 * The facts the To fix list is made of, from what Overview has already read (docs/roadmap.md slice 4.8).
 *
 * Old prices and policies with no renewal date come from Overview's own reads; the month and card facts are read apart (useToFixMoney.ts). Imported lines
 * waiting for a decision are passed in empty: an import is previewed and confirmed in one go, and no line is kept waiting.
 */
export function toFixFacts(options: {
  readonly today: IsoDate;
  /** Readings further behind than the staleness rule allows, with the day last read. */
  readonly stale: readonly { readonly holdingId: string; readonly lastRead: IsoDate }[];
  /** "Fund · Member", as Overview names a holding. */
  readonly holdingName: (holdingId: string) => string;
  readonly policies: readonly {
    readonly id: string;
    readonly name: string;
    readonly renewalOn: IsoDate | null;
    readonly isLapsed: boolean;
    readonly premiumsEndOn: IsoDate | null;
  }[];
  readonly money: Pick<FixFacts, 'unclosedMonths' | 'cardsMissingStatement'>;
}): FixFacts {
  // The fund and not the member, as the board names "Axis Bluechip"; but two members holding the same fund would read as one name twice, so the member stays then.
  const fundOf = (id: string): string => options.holdingName(id).split(' · ')[0] ?? 'A holding';
  // The staleness rule measures from the newest reading, which can be dated ahead of today: a price is listed here only if it is old by today too, so the list never says "(0 days)".
  const old = options.stale.filter((entry) => daysBetween(entry.lastRead, options.today) > STALE_AFTER_DAYS);
  const seen = new Map<string, number>();
  for (const entry of old) seen.set(fundOf(entry.holdingId), (seen.get(fundOf(entry.holdingId)) ?? 0) + 1);
  return {
    staleHoldings: old.map((entry) => ({
      id: entry.holdingId,
      name: (seen.get(fundOf(entry.holdingId)) ?? 0) > 1 ? options.holdingName(entry.holdingId) : fundOf(entry.holdingId),
      daysOld: daysBetween(entry.lastRead, options.today),
    })),
    // A policy whose premiums have ended has no more dates to put on the Calendar, so a renewal date would add nothing: it is left out.
    policiesWithoutRenewal: options.policies
      .filter((policy) => !policy.isLapsed && policy.renewalOn === null && (policy.premiumsEndOn === null || policy.premiumsEndOn >= options.today))
      .map((policy) => ({ id: policy.id, name: policy.name })),
    unclosedMonths: options.money.unclosedMonths,
    importLines: [],
    cardsMissingStatement: options.money.cardsMissingStatement,
  };
}
