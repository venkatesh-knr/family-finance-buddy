/**
 * The mapping from database rows to domain objects.
 *
 * Pure functions, taking `unknown` and returning our types, so the boundary can
 * be tested without a database in front of it. This is the exact point where a
 * provider's response shape stops and the app's vocabulary starts.
 */

import { isIsoDate, istCalendarDate, type IsoDate } from '../lib/dates.ts';
import {
  MalformedRowError,
  optionalString,
  requireBoolean,
  requireOneOf,
  requireRecord,
  requireString,
  toBigIntExact,
} from '../lib/guards.ts';
import { EARMARKS, SCHEMES } from '../domain/earmark.ts';
import { money, type Money } from '../lib/money.ts';
import {
  CAPTURED_VIA,
  CATEGORY_NATURES,
  COMPOUNDINGS,
  COUPON_FREQUENCIES,
  REPAY_MODES,
  DISPOSAL_KINDS,
  HOUSEHOLD_KINDS,
  HOUSEHOLD_ROLES,
  INSTRUMENT_KINDS,
  LOT_KINDS,
  MEMBER_COLOURS,
  PAYMENT_METHODS,
  PROPERTY_KINDS,
  GOLD_FORMS,
  GOLD_PURITIES,
  RECURRING_CADENCES,
  RULE_STATUSES,
  RETIREMENT_TYPES,
  VALUATION_BASES,
  VALUATION_SOURCES,
  VISIBILITIES,
  type DepositRenewal,
  type Disposal,
  type FixedIncomeTerms,
  type GoldRateRow,
  type RecurringRule,
  type RatingChange,
  type Expense,
  type Holding,
  type StatedBalanceRow,
  type Lot,
  type Household,
  type HouseholdRole,
  type Instrument,
  type Member,
  type PaymentMethod,
  type PpfAccount,
  type EntryAccount,
  type PpfEntryRow,
  type Property,
  type PropertyImprovement,
  type PropertyValuation,
  type SchemeRate,
  type ExpenseCategory,
  type Quantity,
  type Valuation,
  type Visibility,
} from './types.ts';

export function requireNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new MalformedRowError(field, 'is not a whole number');
  return value;
}

export function requireIsoDate(value: unknown, field: string): IsoDate {
  const text = requireString(value, field);
  if (!isIsoDate(text)) {
    throw new MalformedRowError(field, `is ${JSON.stringify(text)}, not a calendar date`);
  }
  return text;
}

/**
 * An embedded to-one relation comes back as an object, but a single-element
 * array is also a shape PostgREST produces depending on how it infers the
 * relationship. Accepting both here costs one line and removes a failure that
 * would otherwise only ever show up against a live database.
 */
function unwrapEmbedded(raw: unknown): unknown {
  return Array.isArray(raw) ? raw[0] : raw;
}

/** The IST calendar day of a timestamp, or null if there is none or it is not one. */
export function istDayOf(value: unknown): IsoDate | null {
  if (typeof value !== 'string') return null;
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : istCalendarDate(instant);
}

export function toHousehold(raw: unknown): Household {
  const row = requireRecord(unwrapEmbedded(raw), 'household');
  const fyStartMonth = row['fy_start_month'];
  if (typeof fyStartMonth !== 'number' || !Number.isInteger(fyStartMonth)) {
    throw new MalformedRowError('household.fy_start_month', 'is not a whole month number');
  }
  return {
    id: requireString(row['id'], 'household.id'),
    name: requireString(row['name'], 'household.name'),
    kind: requireOneOf(row['kind'], HOUSEHOLD_KINDS, 'household.kind'),
    baseCurrency: requireString(row['base_currency'], 'household.base_currency'),
    displayCurrency: requireString(row['display_currency'], 'household.display_currency'),
    fyStartMonth,
    createdOn: istDayOf(row['created_at']),
    fire: {
      // Strings, because they arrive from numeric columns and a ratio's
      // precision is the reason those columns are numeric.
      multiplier: String(row['fire_multiplier'] ?? '25'),
      inflationPct: String(row['fire_inflation_pct'] ?? '6'),
      yearsAhead: Number(row['fire_years_ahead'] ?? 10),
      // Defaults for a database that has not had the migration that added them: the figure should
      // assume the least, not fail the load.
      returnPct: String(row['fire_return_pct'] ?? '0'),
      stepUpPct: String(row['fire_step_up_pct'] ?? '0'),
      monthlyContributionMinor: toBigIntExact(
        row['fire_monthly_contribution_minor'] ?? 0,
        'household.fire_monthly_contribution_minor',
      ),
    },
    coverDependencyYears: Number(row['cover_dependency_years'] ?? 10),
  };
}

export function toMember(raw: unknown): Member {
  const row = requireRecord(raw, 'member');
  return {
    id: requireString(row['id'], 'member.id'),
    displayName: requireString(row['display_name'], 'member.display_name'),
    colour: requireOneOf(row['colour'], MEMBER_COLOURS, 'member.colour'),
    isArchived: requireOneOf(row['status'], ['active', 'archived'] as const, 'member.status') === 'archived',
  };
}

export function toRole(raw: unknown): HouseholdRole {
  return requireOneOf(raw, HOUSEHOLD_ROLES, 'membership.role');
}

/**
 * An expense row, with its member resolved from the members already loaded for
 * the household. Passing them in rather than embedding a join keeps this
 * function pure and the row shape flat.
 */
export function toExpense(raw: unknown, membersById: ReadonlyMap<string, Member>): Expense {
  const row = requireRecord(raw, 'expense_txn');

  const memberId = requireString(row['member_id'], 'expense_txn.member_id');
  const member = membersById.get(memberId);
  if (member === undefined) {
    throw new MalformedRowError(
      'expense_txn.member_id',
      `points at a member (${memberId}) that is not in this household`,
    );
  }

  const currency = requireString(row['currency'], 'expense_txn.currency');
  const methodRaw = optionalString(row['method'], 'expense_txn.method');

  return {
    id: requireString(row['id'], 'expense_txn.id'),
    householdId: requireString(row['household_id'], 'expense_txn.household_id'),
    member,
    categoryId: optionalString(row['category_id'], 'expense_txn.category_id'),
    date: requireIsoDate(row['txn_date'], 'expense_txn.txn_date'),
    amount: money(toBigIntExact(row['amount_minor'], 'expense_txn.amount_minor'), currency),
    payee: optionalString(row['payee'], 'expense_txn.payee'),
    accountId: optionalString(row['account_id'], 'expense_txn.account_id'),
    method: methodRaw === null ? null : requireOneOf<PaymentMethod>(methodRaw, PAYMENT_METHODS, 'expense_txn.method'),
    note: optionalString(row['note'], 'expense_txn.note'),
    isVoided: optionalString(row['voided_at'], 'expense_txn.voided_at') !== null,
    visibility: requireOneOf<Visibility>(
      requireString(row['visibility'], 'expense_txn.visibility'),
      VISIBILITIES,
      'expense_txn.visibility',
    ),
    capturedVia: requireOneOf(row['captured_via'], CAPTURED_VIA, 'expense_txn.captured_via'),
  };
}

/**
 * A quantity, kept as a decimal string.
 *
 * PostgREST renders numeric as a string precisely so precision survives the
 * trip, and turning it into a Number here would throw that away for the sake
 * of a type that cannot hold 12.3456789 exactly. It stays a string.
 */
function requireQuantity(value: unknown, field: string): Quantity {
  if (typeof value === 'number') {
    // A driver configured to hand back numerics as numbers has already rounded.
    // Refuse rather than accept a figure that may have lost digits in transit.
    throw new MalformedRowError(
      field,
      'arrived as a number, which cannot hold a fractional share exactly — expected a decimal string',
    );
  }
  const text = requireString(value, field);
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw new MalformedRowError(field, `is ${JSON.stringify(text)}, not a decimal number`);
  }
  return text;
}

export function toInstrument(raw: unknown): Instrument {
  const row = requireRecord(unwrapEmbedded(raw), 'instrument');
  return {
    id: requireString(row['id'], 'instrument.id'),
    name: requireString(row['name'], 'instrument.name'),
    kind: requireOneOf(row['kind'], INSTRUMENT_KINDS, 'instrument.kind'),
    symbol: optionalString(row['symbol'], 'instrument.symbol'),
    isin: optionalString(row['isin'], 'instrument.isin'),
    currency: requireString(row['currency'], 'instrument.currency'),
    exposureCurrency: requireString(row['exposure_currency'], 'instrument.exposure_currency'),
    taxAssetClass: optionalString(row['tax_asset_class'], 'instrument.tax_asset_class') as
      | import('../domain/tax-rules.ts').AssetClass
      | null,
    priceSource: optionalString(row['price_source'], 'instrument.price_source'),
    priceExternalId: optionalString(row['price_external_id'], 'instrument.price_external_id'),
    isForeignAsset: requireBoolean(row['is_foreign_asset'], 'instrument.is_foreign_asset'),
    scheme:
      row['scheme'] === null || row['scheme'] === undefined
        ? null
        : requireOneOf(row['scheme'], SCHEMES, 'instrument.scheme'),
    retirementType:
      row['retirement_type'] === null || row['retirement_type'] === undefined
        ? null
        : requireOneOf(row['retirement_type'], RETIREMENT_TYPES, 'instrument.retirement_type'),
    goldForm:
      row['gold_form'] === null || row['gold_form'] === undefined ? null : requireOneOf(row['gold_form'], GOLD_FORMS, 'instrument.gold_form'),
    goldPurity:
      row['gold_purity'] === null || row['gold_purity'] === undefined
        ? null
        : requireOneOf(row['gold_purity'], GOLD_PURITIES, 'instrument.gold_purity'),
    isArchived:
      requireOneOf(row['status'], ['active', 'archived'] as const, 'instrument.status') === 'archived',
  };
}

/**
 * A holding, with its member and instrument resolved from what the household
 * has already loaded.
 *
 * Neither is embedded in the query. Both foreign keys are composite —
 * (household_id, member_id) and (household_id, instrument_id) — which is what
 * makes it impossible for a holding to reference an instrument from another
 * household. The cost is that PostgREST cannot infer a to-one embed from the
 * single column, so the rows are fetched separately and joined here. That is
 * the trade, and it is the right way round: the guarantee lives in the
 * database, and the inconvenience lives in one function.
 */
export function toHolding(
  raw: unknown,
  membersById: ReadonlyMap<string, Member>,
  instrumentsById: ReadonlyMap<string, Instrument>,
): Holding {
  const row = requireRecord(raw, 'holding');

  const memberId = requireString(row['member_id'], 'holding.member_id');
  const member = membersById.get(memberId);
  if (member === undefined) {
    throw new MalformedRowError(
      'holding.member_id',
      `points at a member (${memberId}) that is not in this household`,
    );
  }

  const instrumentId = requireString(row['instrument_id'], 'holding.instrument_id');
  const instrument = instrumentsById.get(instrumentId);
  if (instrument === undefined) {
    throw new MalformedRowError(
      'holding.instrument_id',
      `points at an instrument (${instrumentId}) that is not in this household`,
    );
  }

  const costMinor = row['cost_minor'];

  return {
    id: requireString(row['id'], 'holding.id'),
    householdId: requireString(row['household_id'], 'holding.household_id'),
    member,
    instrument,
    quantity: requireQuantity(row['quantity'], 'holding.quantity'),
    cost:
      costMinor === null || costMinor === undefined
        ? null
        : money(toBigIntExact(costMinor, 'holding.cost_minor'), instrument.currency),
    openedOn: row['opened_on'] === null || row['opened_on'] === undefined
      ? null
      : requireIsoDate(row['opened_on'], 'holding.opened_on'),
    costAccountId: toCostAccountId(row, instrument.currency),
    visibility: requireOneOf(row['visibility'], VISIBILITIES, 'holding.visibility'),
    earmark: requireOneOf(row['earmark'], EARMARKS, 'holding.earmark'),
    isArchived:
      requireOneOf(row['status'], ['active', 'archived'] as const, 'holding.status') === 'archived',
    archivedOn: istDayOf(row['archived_at']),
    stated: toStatedBalance(row),
  };
}

/**
 * The closing balance a statement reported, if one was recorded.
 *
 * A quantity without a date is refused rather than read as best it can be: the
 * database has a check for it, but a balance with no date is a figure that ages
 * into a wrong one, and this is the last place it can be stopped from being
 * valued on.
 */
function toStatedBalance(row: Record<string, unknown>): StatedBalanceRow | null {
  const quantity = row['stated_quantity'];
  const asOf = row['stated_as_at'];
  const hasQuantity = quantity !== null && quantity !== undefined;
  const hasDate = asOf !== null && asOf !== undefined;

  if (!hasQuantity && !hasDate) return null;
  if (hasQuantity !== hasDate) {
    throw new MalformedRowError(
      'holding.stated_quantity',
      'and holding.stated_as_at must be present together — a balance without a date is not one',
    );
  }

  const batch = row['stated_source_batch_id'];
  const price = row['stated_average_price'];
  const priceCurrency = row['stated_average_price_currency'];
  const hasPrice = price !== null && price !== undefined;
  if (hasPrice !== (priceCurrency !== null && priceCurrency !== undefined)) {
    throw new MalformedRowError('holding.stated_average_price', 'and its currency must be present together — a price with no currency is not one');
  }
  return {
    quantity: requireQuantity(quantity, 'holding.stated_quantity'),
    asOf: requireIsoDate(asOf, 'holding.stated_as_at'),
    sourceBatchId: batch === null || batch === undefined ? null : requireString(batch, 'holding.stated_source_batch_id'),
    averagePrice: hasPrice ? { price: requireString(price, 'holding.stated_average_price'), currency: requireString(priceCurrency, 'holding.stated_average_price_currency') } : null,
  };
}

export function toValuation(raw: unknown): Valuation {
  const row = requireRecord(raw, 'valuation_snapshot');
  const currency = requireString(row['currency'], 'valuation_snapshot.currency');

  return {
    id: requireString(row['id'], 'valuation_snapshot.id'),
    holdingId: requireString(row['holding_id'], 'valuation_snapshot.holding_id'),
    date: requireIsoDate(row['as_of_date'], 'valuation_snapshot.as_of_date'),
    quantity: requireQuantity(row['quantity'], 'valuation_snapshot.quantity'),
    amount: money(toBigIntExact(row['value_minor'], 'valuation_snapshot.value_minor'), currency),
    source: requireOneOf(row['source'], VALUATION_SOURCES, 'valuation_snapshot.source'),
    note: optionalString(row['note'], 'valuation_snapshot.note'),
  };
}

/**
 * An acquisition row.
 *
 * `cost` becomes Money at this boundary rather than staying a loose bigint,
 * because a cost without its currency is the bug the money invariant exists to
 * prevent — and a lot's currency is the instrument's, not the household's.
 */
export function toLot(raw: unknown): Lot {
  const row = requireRecord(raw, 'lot');
  const currency = requireString(row['currency'], 'lot.currency');

  return {
    id: requireString(row['id'], 'lot.id'),
    holdingId: requireString(row['holding_id'], 'lot.holding_id'),
    acquiredOn: requireIsoDate(row['acquired_on'], 'lot.acquired_on'),
    quantity: requireQuantity(row['quantity'], 'lot.quantity'),
    cost: money(toBigIntExact(row['cost_minor'], 'lot.cost_minor'), currency),
    kind: requireOneOf(row['kind'], LOT_KINDS, 'lot.kind'),
    note: optionalString(row['note'], 'lot.note'),
    paidVia: toEntryAccount(row, 'lot', money(toBigIntExact(row['cost_minor'], 'lot.cost_minor'), currency)),
  };
}

/**
 * The account a holding's opening cost was paid from: only one in the instrument's own currency is read, as the database sum reads it. One in another
 * currency is data nothing counts, and showing it as named would say a close counted money it did not.
 */
function toCostAccountId(row: Record<string, unknown>, instrumentCurrency: string): string | null {
  const accountId = optionalString(row['cost_account_id'], 'holding.cost_account_id');
  if (accountId === null) return null;
  const currency = optionalString(row['cost_account_currency'], 'holding.cost_account_currency');
  if (currency === null) throw new MalformedRowError('holding', 'names a cost account without its currency');
  return currency === instrumentCurrency ? accountId : null;
}

/**
 * The account an entry names. The amount is the one the account saw: typed, when the account is in another currency than the entry, and the entry's
 * own otherwise. A row that names an account but not its currency is not one the schema can write, so it is refused here, not guessed at.
 */
function toEntryAccount(row: Record<string, unknown>, table: string, own: Money): EntryAccount | null {
  const accountId = optionalString(row['account_id'], `${table}.account_id`);
  if (accountId === null) return null;
  const currency = optionalString(row['account_currency'], `${table}.account_currency`);
  if (currency === null) throw new MalformedRowError(table, 'names an account without its currency');
  const typed = row['account_amount_minor'];
  const amount = typed === null || typed === undefined ? { ...own, currency } : money(toBigIntExact(typed, `${table}.account_amount_minor`), currency);
  return { accountId, amount };
}

/** A sale row. */
export function toDisposal(raw: unknown): Disposal {
  const row = requireRecord(raw, 'disposal');
  const currency = requireString(row['currency'], 'disposal.currency');

  return {
    id: requireString(row['id'], 'disposal.id'),
    holdingId: requireString(row['holding_id'], 'disposal.holding_id'),
    disposedOn: requireIsoDate(row['disposed_on'], 'disposal.disposed_on'),
    quantity: requireQuantity(row['quantity'], 'disposal.quantity'),
    proceeds: money(toBigIntExact(row['proceeds_minor'], 'disposal.proceeds_minor'), currency),
    kind: requireOneOf(row['kind'], DISPOSAL_KINDS, 'disposal.kind'),
    note: optionalString(row['note'], 'disposal.note'),
    paidVia: toEntryAccount(row, 'disposal', money(toBigIntExact(row['proceeds_minor'], 'disposal.proceeds_minor'), currency)),
  };
}

/**
 * A category row.
 *
 * Shared by the expenses repository and the planning one: the same rows answer
 * "what may I file this under" and "what did we mean to spend", and two
 * mappers would eventually disagree about one of them.
 */
export function toExpenseCategory(raw: unknown): ExpenseCategory {
  const row = requireRecord(raw, 'expense_category');
  const sortOrder = row['sort_order'];
  if (typeof sortOrder !== 'number') {
    throw new MalformedRowError('expense_category.sort_order', 'is not a number');
  }
  return {
    id: requireString(row['id'], 'expense_category.id'),
    name: requireString(row['name'], 'expense_category.name'),
    nature: requireOneOf(row['nature'], CATEGORY_NATURES, 'expense_category.nature'),
    parentId: optionalString(row['parent_id'], 'expense_category.parent_id'),
    isEssential: requireBoolean(row['is_essential'], 'expense_category.is_essential'),
    sortOrder,
    isArchived:
      requireOneOf(row['status'], ['active', 'archived'] as const, 'expense_category.status') ===
      'archived',
  };
}

const RATE_TEXT = /^\d+(\.\d+)?$/;

/** A rate as the decimal string the database sent, refused if it is anything else. */
function requireRate(value: unknown, field: string): string {
  const text = requireString(value, field);
  if (!RATE_TEXT.test(text)) {
    throw new MalformedRowError(field, `is ${JSON.stringify(text)}, not a percentage`);
  }
  return text;
}

function optionalRate(value: unknown, field: string): string | null {
  return value === null || value === undefined ? null : requireRate(value, field);
}

/**
 * The terms of a deposit or a bond.
 *
 * The principal and the rates are read as text the query cast, so neither passes
 * through a double; the rate stays a string all the way to the accrual module.
 */
export function toFixedIncomeTerms(raw: unknown): FixedIncomeTerms {
  const row = requireRecord(raw, 'fixed_income_terms');
  const currency = requireString(row['currency'], 'fixed_income_terms.currency');
  const compounding = row['compounding'];
  const frequency = row['coupon_frequency'];

  return {
    holdingId: requireString(row['holding_id'], 'fixed_income_terms.holding_id'),
    householdId: requireString(row['household_id'], 'fixed_income_terms.household_id'),
    kind: requireOneOf(row['kind'], ['deposit', 'bond'] as const, 'fixed_income_terms.kind'),
    principal: money(toBigIntExact(row['principal_minor'], 'fixed_income_terms.principal_minor'), currency),
    ratePct: requireRate(row['rate_pct'], 'fixed_income_terms.rate_pct'),
    start: requireIsoDate(row['start_date'], 'fixed_income_terms.start_date'),
    maturity: requireIsoDate(row['maturity_date'], 'fixed_income_terms.maturity_date'),
    compounding:
      compounding === null || compounding === undefined
        ? null
        : requireOneOf(compounding, COMPOUNDINGS, 'fixed_income_terms.compounding'),
    couponFrequency:
      frequency === null || frequency === undefined
        ? null
        : requireOneOf(frequency, COUPON_FREQUENCIES, 'fixed_income_terms.coupon_frequency'),
    rating: optionalString(row['rating'], 'fixed_income_terms.rating'),
    repayMode:
      row['repay_mode'] === null || row['repay_mode'] === undefined
        ? null
        : requireOneOf(row['repay_mode'], REPAY_MODES, 'fixed_income_terms.repay_mode'),
    autoRenew: requireBoolean(row['auto_renew'], 'fixed_income_terms.auto_renew'),
    renewalRatePct: optionalRate(row['renewal_rate_pct'], 'fixed_income_terms.renewal_rate_pct'),
    institution: optionalString(row['institution'], 'fixed_income_terms.institution'),
    accountLast4: optionalString(row['account_last4'], 'fixed_income_terms.account_last4'),
    note: optionalString(row['note'], 'fixed_income_terms.note'),
    paidVia: toEntryAccount(row, 'fixed_income_terms', money(toBigIntExact(row['principal_minor'], 'fixed_income_terms.principal_minor'), currency)),
    payoutAccountId: optionalString(row['payout_account_id'], 'fixed_income_terms.payout_account_id'),
  };
}

export function toDepositRenewal(raw: unknown): DepositRenewal {
  const row = requireRecord(raw, 'deposit_renewal');
  const currency = requireString(row['currency'], 'deposit_renewal.currency');

  return {
    id: requireString(row['id'], 'deposit_renewal.id'),
    holdingId: requireString(row['holding_id'], 'deposit_renewal.holding_id'),
    start: requireIsoDate(row['start_date'], 'deposit_renewal.start_date'),
    maturity: requireIsoDate(row['maturity_date'], 'deposit_renewal.maturity_date'),
    principal: money(toBigIntExact(row['principal_minor'], 'deposit_renewal.principal_minor'), currency),
    ratePct: requireRate(row['rate_pct'], 'deposit_renewal.rate_pct'),
    compounding: requireOneOf(row['compounding'], COMPOUNDINGS, 'deposit_renewal.compounding'),
    note: optionalString(row['note'], 'deposit_renewal.note'),
  };
}

/** A change to a bond's rating, from the log the database keeps. */
export function toRatingChange(raw: unknown): RatingChange {
  const row = requireRecord(raw, 'bond_rating_change');
  const seq = Number(row['seq']);
  if (!Number.isSafeInteger(seq)) {
    throw new MalformedRowError('bond_rating_change.seq', `is ${JSON.stringify(row['seq'])}, not a whole number`);
  }
  return {
    id: requireString(row['id'], 'bond_rating_change.id'),
    seq,
    holdingId: requireString(row['holding_id'], 'bond_rating_change.holding_id'),
    from: optionalString(row['from_rating'], 'bond_rating_change.from_rating'),
    to: optionalString(row['to_rating'], 'bond_rating_change.to_rating'),
    changedOn: requireIsoDate(row['changed_on'], 'bond_rating_change.changed_on'),
  };
}

// ─── property ──────────────────────────────────────────────────────────────

/** A numeric(5,2) share arrives as text ("50.00", "100.00"); it is said as a person says it: "50", "100", "33.33". */
function trimShare(raw: string): string {
  return raw.includes('.') ? raw.replace(/0+$/, '').replace(/\.$/, '') : raw;
}

export function toProperty(raw: unknown, membersById: ReadonlyMap<string, Member>): Property {
  const row = requireRecord(raw, 'property');
  const currency = requireString(row['currency'], 'property.currency');
  const memberId = requireString(row['member_id'], 'property.member_id');
  const member = membersById.get(memberId);
  if (member === undefined) {
    throw new MalformedRowError('property.member_id', `${memberId} is not a member of this household`);
  }
  const share = row['co_owner_share_pct'];
  const sharePct = trimShare(typeof share === 'number' ? String(share) : requireString(share, 'property.co_owner_share_pct'));

  return {
    id: requireString(row['id'], 'property.id'),
    member,
    kind: requireOneOf(row['kind'], PROPERTY_KINDS, 'property.kind'),
    label: requireString(row['label'], 'property.label'),
    currency,
    purchaseDate: requireIsoDate(row['purchase_date'], 'property.purchase_date'),
    purchaseCost: money(toBigIntExact(row['purchase_cost_minor'], 'property.purchase_cost_minor'), currency),
    stampDuty: money(toBigIntExact(row['stamp_duty_minor'], 'property.stamp_duty_minor'), currency),
    registration: money(toBigIntExact(row['registration_minor'], 'property.registration_minor'), currency),
    sharePct,
    isSelfOccupied: requireBoolean(row['is_self_occupied'], 'property.is_self_occupied'),
    linkedLiabilityId: optionalString(row['linked_liability_id'], 'property.linked_liability_id'),
    visibility: requireOneOf(row['visibility'], VISIBILITIES, 'property.visibility'),
    isArchived: requireOneOf(row['status'], ['active', 'archived'] as const, 'property.status') === 'archived',
    archivedOn: istDayOf(row['archived_at']),
    note: optionalString(row['note'], 'property.note'),
  };
}

export function toPropertyImprovement(raw: unknown): PropertyImprovement {
  const row = requireRecord(raw, 'property_improvement');
  const currency = requireString(row['currency'], 'property_improvement.currency');
  return {
    id: requireString(row['id'], 'property_improvement.id'),
    propertyId: requireString(row['property_id'], 'property_improvement.property_id'),
    date: requireIsoDate(row['work_date'], 'property_improvement.work_date'),
    description: requireString(row['description'], 'property_improvement.description'),
    amount: money(toBigIntExact(row['amount_minor'], 'property_improvement.amount_minor'), currency),
    isCapital: requireBoolean(row['is_capital'], 'property_improvement.is_capital'),
    isVoided: row['voided_at'] !== null && row['voided_at'] !== undefined,
  };
}

export function toPropertyValuation(raw: unknown): PropertyValuation {
  const row = requireRecord(raw, 'property_valuation');
  const currency = requireString(row['currency'], 'property_valuation.currency');
  return {
    id: requireString(row['id'], 'property_valuation.id'),
    propertyId: requireString(row['property_id'], 'property_valuation.property_id'),
    asOf: requireIsoDate(row['as_of_date'], 'property_valuation.as_of_date'),
    value: money(toBigIntExact(row['value_minor'], 'property_valuation.value_minor'), currency),
    basis: requireOneOf(row['basis'], VALUATION_BASES, 'property_valuation.basis'),
    note: optionalString(row['note'], 'property_valuation.note'),
  };
}

// ─── retirement ────────────────────────────────────────────────────────────

export function toGoldRate(raw: unknown): GoldRateRow {
  const row = requireRecord(raw, 'gold_rate');
  const currency = requireString(row['currency'], 'gold_rate.currency');
  return {
    id: requireString(row['id'], 'gold_rate.id'),
    purity: requireOneOf(row['purity'], GOLD_PURITIES, 'gold_rate.purity'),
    perGram: money(toBigIntExact(row['rate_per_gram_minor'], 'gold_rate.rate_per_gram_minor'), currency),
    asAt: requireIsoDate(row['as_at'], 'gold_rate.as_at'),
    typedAt: requireString(row['created_at'], 'gold_rate.created_at'),
    typedBy: requireString(row['created_by'], 'gold_rate.created_by'),
  };
}

export function toPpfAccount(raw: unknown): PpfAccount {
  const row = requireRecord(raw, 'ppf_account');
  const currency = requireString(row['currency'], 'ppf_account.currency');
  return {
    holdingId: requireString(row['holding_id'], 'ppf_account.holding_id'),
    institution: optionalString(row['institution'], 'ppf_account.institution'),
    accountLast4: optionalString(row['account_last4'], 'ppf_account.account_last4'),
    openingDate: requireIsoDate(row['opening_date'], 'ppf_account.opening_date'),
    openingBalance: money(toBigIntExact(row['opening_balance_minor'], 'ppf_account.opening_balance_minor'), currency),
    openedOn: row['opened_on'] === null || row['opened_on'] === undefined ? null : requireIsoDate(row['opened_on'], 'ppf_account.opened_on'),
    note: optionalString(row['note'], 'ppf_account.note'),
  };
}

export function toPpfEntry(raw: unknown): PpfEntryRow {
  const row = requireRecord(raw, 'ppf_entry');
  const currency = requireString(row['currency'], 'ppf_entry.currency');
  return {
    id: requireString(row['id'], 'ppf_entry.id'),
    holdingId: requireString(row['holding_id'], 'ppf_entry.holding_id'),
    date: requireIsoDate(row['entry_date'], 'ppf_entry.entry_date'),
    amount: money(toBigIntExact(row['amount_minor'], 'ppf_entry.amount_minor'), currency),
    note: optionalString(row['note'], 'ppf_entry.note'),
    isVoided: row['voided_at'] !== null && row['voided_at'] !== undefined,
    paidVia: toPpfAccountOfEntry(row, currency),
  };
}

/** A PPF entry's account is a rupee account by the table's key, so its figure is the payment's own, and a withdrawal's is the positive sum that reached it. */
function toPpfAccountOfEntry(row: Record<string, unknown>, currency: string): EntryAccount | null {
  const accountId = optionalString(row['account_id'], 'ppf_entry.account_id');
  if (accountId === null) return null;
  const minor = toBigIntExact(row['amount_minor'], 'ppf_entry.amount_minor');
  return { accountId, amount: money(minor < 0n ? -minor : minor, currency) };
}

export function toSchemeRate(raw: unknown): SchemeRate {
  const row = requireRecord(raw, 'scheme_rate');
  const rate = row['rate_pct'];
  return {
    scheme: requireOneOf(row['scheme'], ['ppf'] as const, 'scheme_rate.scheme'),
    effectiveFrom: requireIsoDate(row['effective_from'], 'scheme_rate.effective_from'),
    // numeric(6,3) arrives as "7.100" when cast to text; a number is said the same way.
    ratePct: typeof rate === 'number' ? rate.toFixed(3) : requireString(rate, 'scheme_rate.rate_pct'),
  };
}

/** A recurring rule: what recurs, how often, on which day, and whether it posts itself. */
export function toRecurringRule(raw: unknown): RecurringRule {
  const row = requireRecord(raw, 'recurring_rule');
  const currency = requireString(row['currency'], 'recurring_rule.currency');
  const method = optionalString(row['method'], 'recurring_rule.method');
  return {
    id: requireString(row['id'], 'recurring_rule.id'),
    householdId: requireString(row['household_id'], 'recurring_rule.household_id'),
    name: requireString(row['name'], 'recurring_rule.name'),
    categoryId: requireString(row['category_id'], 'recurring_rule.category_id'),
    memberId: requireString(row['member_id'], 'recurring_rule.member_id'),
    amount: money(toBigIntExact(row['amount_minor'], 'recurring_rule.amount_minor'), currency),
    cadence: requireOneOf(row['cadence'], RECURRING_CADENCES, 'recurring_rule.cadence'),
    dueDay: requireNumber(row['due_day'], 'recurring_rule.due_day'),
    nextDue: requireIsoDate(row['next_due'], 'recurring_rule.next_due'),
    payee: optionalString(row['payee'], 'recurring_rule.payee'),
    method: method === null ? null : requireOneOf(method, PAYMENT_METHODS, 'recurring_rule.method'),
    visibility: requireOneOf(row['visibility'], VISIBILITIES, 'recurring_rule.visibility'),
    autoPost: requireBoolean(row['auto_post'], 'recurring_rule.auto_post'),
    reminderDays: requireNumber(row['reminder_days'], 'recurring_rule.reminder_days'),
    status: requireOneOf(row['status'], RULE_STATUSES, 'recurring_rule.status'),
  };
}
