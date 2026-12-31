/**
 * The holdings repository: what is owned, and what it was worth.
 *
 *   listHoldings()      — everything the screen needs in one load
 *   addHolding()        — an instrument and a position in it
 *   recordValuation()   — one dated reading
 *
 *   updateHolding()     — correct a position, and the instrument behind it
 *   archiveHolding()    — retire a position without deleting it
 *
 * Lots and sales are read here too, though they are written in lots.ts: a
 * parcel is a purchase and a sale together, so a screen that loaded one
 * without the other could not show a gain at all.
 *
 * Same seam as expenses: no Supabase type crosses back out, and no method takes
 * a householdId it could use to look somewhere it does not belong. Row-level
 * security decides the scope; these functions only ask.
 */

import { supabase } from './client.ts';
import { currentAccountId } from './account.ts';
import { parseQuantity, quantityToNumeric } from '../lib/quantity.ts';
import { MalformedRowError, requireRecord, requireString, toBigIntExact } from '../lib/guards.ts';
import type { IsoDate } from '../lib/dates.ts';
import type { Earmark, Scheme } from '../domain/earmark.ts';
import { toDisposal, toHolding, toInstrument, toLot, toMember, toValuation } from './mapping.ts';
import { isKnownCurrency, money, type Money } from '../lib/money.ts';
import {
  NoHouseholdError,
  type Disposal,
  type Holding,
  type HoldingListing,
  type Lot,
  type InstrumentKind,
  type Member,
  type NewHolding,
  type PersonalHoldingTotal,
  type Quantity,
  type Visibility,
  type NewValuation,
  type Uuid,
  type Valuation,
} from './types.ts';
import { toHousehold, toRole } from './mapping.ts';

const CAN_WRITE: readonly string[] = ['owner', 'partner', 'contributor'];

// Two things are going on in these column lists.
//
// No embed: both foreign keys on holding are composite, so PostgREST cannot
// infer a to-one relationship from instrument_id alone — the same reason
// listExpenses resolves members from a separate query rather than a join.
//
// And ::text on every exact number. PostgREST renders numeric and bigint as
// JSON numbers, which are doubles: 12.34567891 survives, a long enough
// quantity does not, and neither does an amount above 2^53. Casting in the
// query makes the database hand over the decimal string it already holds, so
// precision is never a matter of luck about magnitude.
export const HOLDING_COLUMNS =
  'id, household_id, member_id, instrument_id, quantity::text, cost_minor::text, cost_account_id, cost_account_currency, opened_on, status, archived_at, visibility, earmark, stated_quantity::text, stated_as_at, stated_source_batch_id, stated_average_price::text, stated_average_price_currency';

export const INSTRUMENT_COLUMNS =
  'id, name, kind, symbol, isin, currency, exposure_currency, is_foreign_asset, scheme, status, tax_asset_class, price_source, price_external_id, retirement_type, gold_form, gold_purity';

export const VALUATION_COLUMNS =
  'id, holding_id, as_of_date, quantity::text, value_minor::text, currency, source, note';

export const LOT_COLUMNS =
  'id, holding_id, acquired_on, quantity::text, cost_minor::text, currency, kind, note, account_id, account_currency, account_amount_minor::text';

export const DISPOSAL_COLUMNS =
  'id, holding_id, disposed_on, quantity::text, proceeds_minor::text, currency, kind, note, account_id, account_currency, account_amount_minor::text';

/**
 * `includeArchived` is for the screens that draw the past: an archived holding is
 * still part of every month before it was archived, and a listing that never
 * returns it cannot keep it there. The Holdings screen leaves it off, because an
 * archived holding is not something to list as held.
 */
export async function listHoldings(
  options: { householdId?: Uuid; includeArchived?: boolean } = {},
): Promise<HoldingListing> {
  const client = supabase();

  // See the note in expenses.ts: this narrows the view, and cannot widen access.
  // The caller's own membership. Not every membership in the household: see account.ts.
  const accountId = await currentAccountId();
  let membershipQuery = client
    .from('membership')
    .select('id, role, member_id, user_account_id, household:household_id (*)')
    .eq('user_account_id', accountId)
    .is('revoked_at', null)
    .order('created_at', { ascending: true });

  if (options.householdId !== undefined) {
    membershipQuery = membershipQuery.eq('household_id', options.householdId);
  }

  const membershipResult = await membershipQuery.limit(1);

  if (membershipResult.error !== null) throw asRepositoryError(membershipResult.error);

  const membership = membershipResult.data[0];
  if (membership === undefined) throw new NoHouseholdError();

  const household = toHousehold(membership.household);
  const role = toRole(membership.role);

  const membersResult = await client
    .from('member')
    .select('id, display_name, colour, status')
    .eq('household_id', household.id)
    .order('display_name', { ascending: true });

  if (membersResult.error !== null) throw asRepositoryError(membersResult.error);

  const members: Member[] = membersResult.data.map(toMember);
  const membersById = new Map(members.map((member) => [member.id, member]));

  const instrumentsResult = await client
    .from('instrument')
    .select(INSTRUMENT_COLUMNS)
    .eq('household_id', household.id);

  if (instrumentsResult.error !== null) throw asRepositoryError(instrumentsResult.error);

  const instrumentsById = new Map(
    instrumentsResult.data.map((row) => {
      const instrument = toInstrument(row);
      return [instrument.id, instrument] as const;
    }),
  );

  // Scoped to the household in view. See the note in expenses.ts: policies keep
  // other households out, not your own other household.
  let holdingsQuery = client
    .from('holding')
    .select(HOLDING_COLUMNS)
    .eq('household_id', household.id);
  if (options.includeArchived !== true) holdingsQuery = holdingsQuery.eq('status', 'active');
  const holdingsResult = await holdingsQuery.order('created_at', { ascending: true });

  if (holdingsResult.error !== null) throw asRepositoryError(holdingsResult.error);

  const holdings: Holding[] = holdingsResult.data.map((row) =>
    toHolding(row, membersById, instrumentsById),
  );

  // Every reading, not just this year's. The peak is a calendar-year question
  // and the tax year is a different one, so the screen is given the readings
  // and the domain decides which belong to which period.
  const valuationsResult = await client
    .from('valuation_snapshot')
    .select(VALUATION_COLUMNS)
    .eq('household_id', household.id)
    .order('as_of_date', { ascending: false });

  if (valuationsResult.error !== null) throw asRepositoryError(valuationsResult.error);

  const valuations: Valuation[] = valuationsResult.data.map(toValuation);

  // Oldest first, both of them: that is the order FIFO consumes lots in, and
  // sorting here rather than in the matcher means the rows arrive in the shape
  // the arithmetic wants instead of being re-sorted on every render.
  const lotsResult = await client
    .from('lot')
    .select(LOT_COLUMNS)
    .eq('household_id', household.id)
    .order('acquired_on', { ascending: true })
    .order('id', { ascending: true });

  if (lotsResult.error !== null) throw asRepositoryError(lotsResult.error);

  const disposalsResult = await client
    .from('disposal')
    .select(DISPOSAL_COLUMNS)
    .eq('household_id', household.id)
    .order('disposed_on', { ascending: true })
    .order('id', { ascending: true });

  if (disposalsResult.error !== null) throw asRepositoryError(disposalsResult.error);

  const lots: Lot[] = lotsResult.data.map(toLot);
  const disposals: Disposal[] = disposalsResult.data.map(toDisposal);

  return {
    household,
    viewer: {
      accountId: String(membership.user_account_id),
      memberId: String(membership.member_id),
      role,
      canRecord: CAN_WRITE.includes(role),
      canFileForOthers: role === 'owner' || role === 'partner',
    },
    members,
    holdings,
    valuations,
    lots,
    disposals,
  };
}

/**
 * Record an instrument and a position in it.
 *
 * Two inserts, and deliberately not wrapped in a transaction: PostgREST has no
 * multi-statement transaction, so a database function would be needed to make
 * this atomic. The failure it guards against is a stranded instrument with no
 * holding — untidy, visible, and harmless, since an instrument on its own
 * values nothing and can be reused by the next attempt. Worth revisiting if
 * instrument creation ever gains side effects.
 */
export async function addHolding(input: NewHolding): Promise<{ readonly holdingId: string }> {
  const client = supabase();

  const instrumentResult = await client
    .from('instrument')
    .insert({
      household_id: input.householdId,
      name: input.instrument.name,
      kind: input.instrument.kind,
      symbol: input.instrument.symbol ?? null,
      currency: input.instrument.currency,
      exposure_currency: input.instrument.exposureCurrency,
      is_foreign_asset: input.instrument.isForeignAsset,
      ...(input.instrument.scheme === undefined ? {} : { scheme: input.instrument.scheme }),
      ...(input.instrument.retirementType === undefined ? {} : { retirement_type: input.instrument.retirementType }),
      ...(input.instrument.goldForm === undefined ? {} : { gold_form: input.instrument.goldForm }),
      ...(input.instrument.goldPurity === undefined ? {} : { gold_purity: input.instrument.goldPurity }),
      ...(input.instrument.taxAssetClass === undefined ? {} : { tax_asset_class: input.instrument.taxAssetClass }),
      ...(input.instrument.isin === undefined || input.instrument.isin === null ? {} : { isin: input.instrument.isin }),
      ...(input.instrument.priceSource === undefined || input.instrument.priceSource === null
        ? {}
        : { price_source: input.instrument.priceSource, price_external_id: input.instrument.priceExternalId ?? null }),
    })
    .select('id')
    .single();

  if (instrumentResult.error !== null) throw asRepositoryError(instrumentResult.error);

  const holdingResult = await client
    .from('holding')
    .insert({
      household_id: input.householdId,
      member_id: input.memberId,
      instrument_id: String(instrumentResult.data.id),
      // A decimal string, never a number: a fractional share must not pass
      // through a double on its way to a numeric column.
      quantity: input.quantity,
      cost_minor: input.cost === null || input.cost === undefined ? null : input.cost.minor.toString(),
      opened_on: input.openedOn ?? null,
      ...(input.earmark === undefined ? {} : { earmark: input.earmark }),
    })
    .select('id')
    .single();

  if (holdingResult.error !== null) throw asRepositoryError(holdingResult.error);
  return { holdingId: String(holdingResult.data.id) };
}

/**
 * Record what a holding was worth on a date.
 *
 * An upsert on (holding_id, as_of_date), because correcting a misread figure
 * should replace it rather than leave two rows disagreeing about one day.
 */
export async function recordValuation(input: NewValuation): Promise<void> {
  const client = supabase();

  if (input.amount.minor < 0n) {
    throw new Error('A valuation cannot be negative.');
  }

  const result = await client.from('valuation_snapshot').upsert(
    {
      household_id: input.householdId,
      holding_id: input.holdingId,
      as_of_date: input.date,
      quantity: input.quantity,
      value_minor: input.amount.minor.toString(),
      currency: input.amount.currency,
      source: input.source ?? 'manual',
      note: input.note ?? null,
    },
    { onConflict: 'holding_id,as_of_date' },
  );

  if (result.error !== null) throw asRepositoryError(result.error);
}

/**
 * Carry this month's readings to the month end.
 *
 * Deliberately a button and not something the app does on load. It writes
 * rows, and a screen that quietly writes rows is harder to trust than one that
 * says what it is about to do — which matters more here than usual, because
 * the whole argument for this app is that you can check what it did.
 *
 * Returns what it carried and, more usefully, how many holdings it could not
 * read at all: those are the ones whose peak for the year is now permanently a
 * lower bound.
 */
export async function closeMonth(input: {
  householdId: Uuid;
  monthEnd: IsoDate;
}): Promise<{ carried: number; unread: number }> {
  const client = supabase();

  const { data, error } = await client.rpc('close_month', {
    target_household_id: input.householdId,
    month_end: input.monthEnd,
  });

  if (error !== null) throw asRepositoryError(error);

  // A set-returning function comes back as an array of one row.
  const row = Array.isArray(data) ? data[0] : data;
  const record = requireRecord(row, 'close_month');
  return {
    carried: Number(record['carried'] ?? 0),
    unread: Number(record['unread'] ?? 0),
  };
}

interface ProviderError {
  readonly message: string;
  readonly code?: string | undefined;
}

function asRepositoryError(error: ProviderError): Error {
  if (error.code === '42501') {
    return new Error('You do not have permission to do that in this household.');
  }
  if (error.code === '23505') {
    return new Error('That already exists — check whether it has been recorded once already.');
  }
  return new Error(error.message);
}

/**
 * Other members' personal holdings, one sum each.
 *
 * The half of §20 the holding policy promised and nothing delivered until
 * `20260911120000`: without this, every asset total in the app is short by
 * whatever the rest of the household holds privately, and two members looking
 * at "what we are worth" see different figures.
 *
 * Failing is not the same as empty, and must not be flattened into `[]`. A
 * household with private holdings would then show a total that is too low —
 * the exact failure the function exists to prevent, silently.
 */
export async function listPersonalHoldingTotals(
  householdId: Uuid,
): Promise<readonly PersonalHoldingTotal[]> {
  const client = supabase();

  // Named argument: PostgREST resolves a function by parameter name, and a
  // positional call would not find it at all.
  const { data, error } = await client.rpc('personal_holding_totals', {
    target_household_id: householdId,
  });

  if (error !== null) throw asRepositoryError(error);
  if (data === null) return [];
  if (!Array.isArray(data)) {
    throw new MalformedRowError('personal_holding_totals', 'did not return a set of rows');
  }

  return data.map((row: unknown) => {
    const record = requireRecord(row, 'personal_holding_totals');
    const unvalued = record['unvalued'];
    return {
      memberId: requireString(record['member_id'], 'personal_holding_totals.member_id'),
      // Refuses a figure too large to have survived JSON rather than rounding
      // it: a sum that cannot be trusted throws instead of understating a
      // household total by a few paise.
      total: money(
        toBigIntExact(record['total_minor'], 'personal_holding_totals.total_minor'),
        requireString(record['currency'], 'personal_holding_totals.currency'),
      ),
      unvalued: typeof unvalued === 'number' ? unvalued : 0,
    };
  });
}

/**
 * Retire a holding.
 *
 * Archived, never deleted: "members and categories are archived, never deleted
 * — their history is the household's arithmetic. Deletes are soft everywhere."
 * A holding is the strongest case for that rule rather than an exception to
 * it. Its valuations are the only record of what the household was worth on
 * the dates they cover, and a Schedule FA peak is computed from readings that
 * cannot be reconstructed from anything else — so removing the row would take
 * a disclosure figure with it. Archiving takes it off the screen and out of
 * every total, and leaves the arithmetic of past years intact.
 *
 * `archived_at` is set in the same statement because the schema pairs them:
 * `holding_archived_at_matches_status` refuses a status without a date, which
 * is what stops "archived" from being a flag somebody forgets to timestamp.
 *
 * The returned rows are checked rather than only the error. A policy-refused
 * update comes back with neither, which reads as success — the screen would
 * then hide a row the database still has.
 */
export async function archiveHolding(id: Uuid): Promise<void> {
  const client = supabase();

  const { data, error } = await client
    .from('holding')
    .update({ status: 'archived', archived_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');

  if (error !== null) throw asRepositoryError(error);
  if ((data ?? []).length === 0) {
    throw new Error('That holding could not be archived. It may belong to another member.');
  }
}

export interface HoldingPatch {
  readonly quantity?: Quantity;
  readonly cost?: Money | null;
  /**
   * The account the opening cost was paid from, with its currency, which has to be the cost's own. Null names none; clearing the cost clears it too
   * (LI-I34). Left out, what is there is left.
   */
  readonly costAccount?: { readonly accountId: Uuid; readonly currency: string } | null;
  readonly openedOn?: IsoDate | null;
  readonly visibility?: Visibility;
  /** What this household's money here is for. */
  readonly earmark?: Earmark;
  readonly instrument?: {
    readonly name?: string;
    readonly symbol?: string | null;
    readonly kind?: InstrumentKind;
    readonly currency?: string;
    readonly exposureCurrency?: string;
    readonly isForeignAsset?: boolean;
    /** Null clears it. The database refuses one on anything but a deposit, so a kind change away from deposit sends null with it. */
    readonly scheme?: Scheme | null;
    readonly taxAssetClass?: string | null;
    readonly priceSource?: string | null;
    readonly priceExternalId?: string | null;
  };
}

/**
 * Correct a position, and the instrument behind it.
 *
 * Two tables, two statements, and deliberately not a transaction — PostgREST
 * has none, and a database function to wrap them would buy atomicity over a
 * failure whose worst outcome is a name that saved and a quantity that did
 * not, both visible on the screen the moment it reloads. The instrument goes
 * first: it is the one somebody is usually fixing, and a half-applied edit is
 * better the way round where the visible error is corrected.
 *
 * Rows returned are checked, not only the error. A policy-refused update comes
 * back with neither and reads as success — the screen would then show a change
 * the database refused, which is the worst of both.
 */
export async function updateHolding(
  id: Uuid,
  instrumentId: Uuid,
  patch: HoldingPatch,
): Promise<void> {
  const client = supabase();

  if (patch.instrument !== undefined) {
    const fields: Record<string, unknown> = {};
    const i = patch.instrument;
    if (i.name !== undefined) {
      if (i.name.trim() === '') throw new Error('A holding needs a name.');
      fields['name'] = i.name.trim();
    }
    if (i.symbol !== undefined) fields['symbol'] = i.symbol === null ? null : i.symbol.trim().toUpperCase();
    if (i.kind !== undefined) fields['kind'] = i.kind;
    if (i.currency !== undefined) {
      if (!isKnownCurrency(i.currency)) throw new Error('That is not a currency.');
      fields['currency'] = i.currency;
    }
    if (i.exposureCurrency !== undefined) {
      if (!isKnownCurrency(i.exposureCurrency)) throw new Error('That is not a currency.');
      fields['exposure_currency'] = i.exposureCurrency;
    }
    if (i.isForeignAsset !== undefined) fields['is_foreign_asset'] = i.isForeignAsset;
    if (i.scheme !== undefined) fields['scheme'] = i.scheme;
    if (i.taxAssetClass !== undefined) {
      fields['tax_asset_class'] = i.taxAssetClass === '' ? null : i.taxAssetClass;
    }
    // Both or neither, as the schema insists. Sent together so a half-set pair
    // is refused here with a sentence rather than by a constraint with a code.
    if (i.priceSource !== undefined || i.priceExternalId !== undefined) {
      const source = i.priceSource === '' ? null : (i.priceSource ?? null);
      const externalId = i.priceExternalId === '' ? null : (i.priceExternalId ?? null);
      if ((source === null) !== (externalId === null)) {
        throw new Error(
          'A price feed needs both a source and the code it knows this instrument by, or neither.',
        );
      }
      fields['price_source'] = source;
      fields['price_external_id'] = externalId === null ? null : externalId.trim();
    }

    if (Object.keys(fields).length > 0) {
      const { data, error } = await client
        .from('instrument')
        .update(fields)
        .eq('id', instrumentId)
        .select('id');
      if (error !== null) throw asRepositoryError(error);
      if ((data ?? []).length === 0) {
        throw new Error('That instrument could not be changed.');
      }
    }
  }

  const fields: Record<string, unknown> = {};
  if (patch.quantity !== undefined) {
    const quantity = parseQuantity(patch.quantity);
    if (quantity <= 0n) throw new Error('A holding is of some quantity. Archive it instead.');
    fields['quantity'] = quantityToNumeric(quantity);
  }
  if (patch.cost !== undefined) {
    fields['cost_minor'] = patch.cost === null ? null : patch.cost.minor.toString();
  }
  if (patch.costAccount !== undefined || patch.cost === null) {
    const named = patch.cost === null ? null : (patch.costAccount ?? null);
    if (named !== null && patch.cost !== undefined && patch.cost !== null && named.currency !== patch.cost.currency) {
      throw new Error('The account the cost was paid from has to be in the same currency as the cost.');
    }
    fields['cost_account_id'] = named === null ? null : named.accountId;
    fields['cost_account_currency'] = named === null ? null : named.currency;
  }
  if (patch.openedOn !== undefined) fields['opened_on'] = patch.openedOn;
  if (patch.visibility !== undefined) fields['visibility'] = patch.visibility;
  if (patch.earmark !== undefined) fields['earmark'] = patch.earmark;

  if (Object.keys(fields).length === 0) return;

  const { data, error } = await client.from('holding').update(fields).eq('id', id).select('id');
  if (error !== null) throw asRepositoryError(error);
  if ((data ?? []).length === 0) {
    throw new Error('That holding could not be changed. It may belong to another member.');
  }
}
