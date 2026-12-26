/**
 * The holdings export repository (docs/design/investments.md, part A): the signed-in member's own rows, and the record that they
 * were taken.
 *
 * The holdings are asked for by the caller's own `member_id`, not left to row-level security (an owner can read the whole household,
 * and the file is theirs alone, IV-I1), and their purchases, sales and values by those holdings' ids. Each is read a page at a time:
 * PostgREST caps a response at a thousand rows, and a file that says its purchases are complete must have them all.
 */

import type { HoldingsInput } from '../domain/export/holdingsFile.ts';
import { currentAccountId } from './account.ts';
import { supabase } from './client.ts';
import { DISPOSAL_COLUMNS, HOLDING_COLUMNS, INSTRUMENT_COLUMNS, LOT_COLUMNS, VALUATION_COLUMNS } from './holdings.ts';
import { toDisposal, toHolding, toInstrument, toLot, toMember, toValuation } from './mapping.ts';
import { NoHouseholdError, type Uuid } from './types.ts';

const PAGE = 1000;
/** Ids in one request's address: enough to be quick, few enough to fit. */
const IDS = 100;

export interface OwnHoldings {
  readonly householdId: Uuid;
  readonly rows: Omit<HoldingsInput, 'now'>;
}

interface Answer {
  readonly data: unknown;
  readonly error: { readonly message: string } | null;
}

async function every(page: (from: number, to: number) => PromiseLike<Answer>): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error !== null) throw new Error('Your holdings could not be read, so no file was made. Try again.');
    const found = (data ?? []) as unknown[];
    rows.push(...found);
    if (found.length < PAGE) return rows;
  }
}

async function ofHoldings(table: 'lot' | 'disposal' | 'valuation_snapshot', columns: string, ids: readonly string[]): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let at = 0; at < ids.length; at += IDS) {
    const some = ids.slice(at, at + IDS);
    rows.push(...(await every((from, to) => supabase().from(table).select(columns).in('holding_id', some).order('id', { ascending: true }).range(from, to))));
  }
  return rows;
}

export async function readOwnHoldings(householdId: Uuid): Promise<OwnHoldings> {
  const client = supabase();
  const accountId = await currentAccountId();
  const membership = await client.from('membership').select('member_id').eq('user_account_id', accountId).eq('household_id', householdId).is('revoked_at', null).limit(1);
  if (membership.error !== null) throw new Error('Your holdings could not be read, so no file was made. Try again.');
  const mine = (membership.data as unknown as { member_id: string }[] | null)?.[0];
  if (mine === undefined) throw new NoHouseholdError();
  const memberId = String(mine.member_id);

  const members = (await every((from, to) => client.from('member').select('id, display_name, colour, status').eq('id', memberId).range(from, to))).map(toMember);
  const instruments = (
    await every((from, to) => client.from('instrument').select(INSTRUMENT_COLUMNS).eq('household_id', householdId).order('id', { ascending: true }).range(from, to))
  ).map(toInstrument);
  const membersById = new Map(members.map((member) => [member.id, member]));
  const instrumentsById = new Map(instruments.map((instrument) => [instrument.id, instrument]));

  const holdings = (
    await every((from, to) =>
      client.from('holding').select(HOLDING_COLUMNS).eq('household_id', householdId).eq('member_id', memberId).eq('status', 'active').order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to),
    )
  )
    .map((row) => toHolding(row, membersById, instrumentsById))
    .map((holding) => ({
      id: holding.id,
      memberId: holding.member.id,
      isPrivate: holding.visibility === 'personal',
      isArchived: holding.isArchived,
      quantity: holding.quantity,
      stated: holding.stated === null ? null : { quantity: holding.stated.quantity, asOf: holding.stated.asOf },
      instrument: holding.instrument,
    }));
  const ids = holdings.map((holding) => holding.id);

  return {
    householdId,
    rows: {
      memberId,
      holdings,
      lots: (await ofHoldings('lot', LOT_COLUMNS, ids)).map(toLot),
      disposals: (await ofHoldings('disposal', DISPOSAL_COLUMNS, ids)).map(toDisposal),
      valuations: (await ofHoldings('valuation_snapshot', VALUATION_COLUMNS, ids)).map(toValuation),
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
