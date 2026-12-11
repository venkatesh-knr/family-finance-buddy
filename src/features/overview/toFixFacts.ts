import type { FixFacts } from '../../domain/toFix.ts';
import { daysBetween, type IsoDate } from '../../lib/dates.ts';

/**
 * The facts the To fix list is made of, from what Overview has already read (docs/roadmap.md slice 4.8).
 *
 * Two of the five kinds are fed today: old prices and policies with no renewal date. The other three (a month not closed, an imported line waiting
 * for a decision, a card statement missing) are read by the Money screen's own hooks and are passed in empty here until they are lifted out of it:
 * an item the list cannot see is one it does not show, and it never says there is nothing to fix for what it did not read.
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
}): FixFacts {
  // The fund and not the member, as the board names "Axis Bluechip"; but two members holding the same fund would read as one name twice, so the member stays then.
  const fundOf = (id: string): string => options.holdingName(id).split(' · ')[0] ?? 'A holding';
  const seen = new Map<string, number>();
  for (const entry of options.stale) seen.set(fundOf(entry.holdingId), (seen.get(fundOf(entry.holdingId)) ?? 0) + 1);
  return {
    staleHoldings: options.stale.map((entry) => ({
      id: entry.holdingId,
      name: (seen.get(fundOf(entry.holdingId)) ?? 0) > 1 ? options.holdingName(entry.holdingId) : fundOf(entry.holdingId),
      daysOld: Math.max(0, daysBetween(entry.lastRead, options.today)),
    })),
    // A policy whose premiums have ended has no more dates to put on the Calendar, so a renewal date would add nothing: it is left out.
    policiesWithoutRenewal: options.policies
      .filter((policy) => !policy.isLapsed && policy.renewalOn === null && (policy.premiumsEndOn === null || policy.premiumsEndOn >= options.today))
      .map((policy) => ({ id: policy.id, name: policy.name })),
    unclosedMonths: [],
    importLines: [],
    cardsMissingStatement: [],
  };
}
