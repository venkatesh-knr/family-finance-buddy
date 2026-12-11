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
  readonly policies: readonly { readonly id: string; readonly name: string; readonly renewalOn: IsoDate | null; readonly isLapsed: boolean }[];
}): FixFacts {
  return {
    staleHoldings: options.stale.map((entry) => ({
      id: entry.holdingId,
      // The fund and not the member: the board names "Axis Bluechip", and the household's own list of holdings has the member beside it.
      name: options.holdingName(entry.holdingId).split(' · ')[0] ?? 'A holding',
      daysOld: Math.max(0, daysBetween(entry.lastRead, options.today)),
    })),
    policiesWithoutRenewal: options.policies
      .filter((policy) => !policy.isLapsed && policy.renewalOn === null)
      .map((policy) => ({ id: policy.id, name: policy.name })),
    unclosedMonths: [],
    importLines: [],
    cardsMissingStatement: [],
  };
}
