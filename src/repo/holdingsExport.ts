/**
 * The holdings export repository (docs/design/investments.md, part A): the signed-in member's own rows, and the record that they
 * were taken.
 *
 * Every read is filtered by the caller's own `member_id`, not left to row-level security: an owner can read the whole household, and
 * the file is theirs alone (IV-I1). The builder checks again.
 */

import type { HoldingsInput } from '../domain/export/holdingsFile.ts';
import { supabase } from './client.ts';
import { listHoldings } from './holdings.ts';
import type { Uuid } from './types.ts';

export interface OwnHoldings {
  readonly householdId: Uuid;
  readonly rows: Omit<HoldingsInput, 'now'>;
}

export async function readOwnHoldings(householdId?: Uuid): Promise<OwnHoldings> {
  const listing = await listHoldings(householdId === undefined ? {} : { householdId });
  const memberId = listing.viewer.memberId;

  const holdings = listing.holdings
    .filter((holding) => holding.member.id === memberId)
    .map((holding) => ({
      id: holding.id,
      memberId: holding.member.id,
      isPrivate: holding.visibility === 'personal',
      isArchived: holding.isArchived,
      quantity: holding.quantity,
      stated: holding.stated === null ? null : { quantity: holding.stated.quantity, asOf: holding.stated.asOf },
      instrument: holding.instrument,
    }));
  const own = new Set(holdings.map((holding) => holding.id));

  return {
    householdId: listing.household.id,
    rows: {
      memberId,
      holdings,
      lots: listing.lots.filter((lot) => own.has(lot.holdingId)),
      disposals: listing.disposals.filter((sale) => own.has(sale.holdingId)),
      valuations: listing.valuations.filter((value) => own.has(value.holdingId)),
    },
  };
}

/** Counts only, never a figure or a name. If this throws there is no file (IV-I6). */
export async function recordHoldingsExport(householdId: Uuid, counts: { readonly stock: number; readonly mutualFund: number; readonly etf: number }): Promise<void> {
  const { error } = await supabase().rpc('record_holdings_export', {
    target_household_id: householdId,
    stocks: counts.stock,
    mutual_funds: counts.mutualFund,
    etfs: counts.etf,
  });
  if (error !== null) throw new Error('The export could not be noted in your activity, so no file was made. Try again.');
}
