import { describe, expect, it } from 'vitest';
import { toDisposal, toExpense, toLot, toRecurringRule, toHolding, toHousehold, toInstrument, toMember, toValuation, toDepositRenewal, toFixedIncomeTerms, toPpfAccount, toPpfEntry, toProperty, toPropertyImprovement, toPropertyValuation, toRatingChange, toSchemeRate } from './mapping.ts';
import { MalformedRowError } from '../lib/guards.ts';
import type { Member } from './types.ts';

const ravi: Member = { id: 'm-1', displayName: 'Ravi', colour: 'c1', isArchived: false };
const membersById = new Map<string, Member>([[ravi.id, ravi]]);

const row = {
  id: 'e-1',
  household_id: 'h-1',
  member_id: 'm-1',
  txn_date: '2026-04-05',
  amount_minor: 248000,
  currency: 'INR',
  payee: 'Big Basket',
  method: 'upi',
  note: null,
  voided_at: null,
  visibility: 'household',
  captured_via: 'typed',
};

describe('toExpense', () => {
  it('keeps the account an entry was paid from, and none where none is said', () => {
    expect(toExpense({ ...row, account_id: 'a-9' }, membersById).accountId).toBe('a-9');
    expect(toExpense({ ...row, account_id: null }, membersById).accountId).toBeNull();
  });

  it('maps a row into a domain object with money as minor units', () => {
    const expense = toExpense(row, membersById);
    expect(expense.amount.minor).toBe(248000n);
    expect(expense.amount.currency).toBe('INR');
    expect(expense.date).toBe('2026-04-05');
    expect(expense.member.displayName).toBe('Ravi');
    expect(expense.payee).toBe('Big Basket');
    expect(expense.method).toBe('upi');
    expect(expense.note).toBeNull();
    expect(expense.isVoided).toBe(false);
    expect(expense.visibility).toBe('household');
  });

  it('keeps a foreign amount in its own currency', () => {
    const expense = toExpense({ ...row, amount_minor: 1299, currency: 'USD' }, membersById);
    expect(expense.amount).toEqual({ minor: 1299n, currency: 'USD' });
  });

  it('reads a voided row as voided', () => {
    const expense = toExpense({ ...row, voided_at: '2026-04-06T09:00:00Z' }, membersById);
    expect(expense.isVoided).toBe(true);
  });

  it('refuses an amount that could not have survived JSON intact', () => {
    expect(() => toExpense({ ...row, amount_minor: 2 ** 53 }, membersById)).toThrow(/too large/);
  });

  it('refuses a fractional amount: minor units are whole', () => {
    expect(() => toExpense({ ...row, amount_minor: 2480.5 }, membersById)).toThrow(/whole number/);
  });

  it('refuses a timestamp where a calendar date belongs', () => {
    expect(() => toExpense({ ...row, txn_date: '2026-04-05T00:00:00Z' }, membersById)).toThrow(
      /calendar date/,
    );
  });

  it('reads a private row as private', () => {
    const expense = toExpense({ ...row, visibility: 'personal' }, membersById);
    expect(expense.visibility).toBe('personal');
  });

  it('refuses a row with no visibility at all, rather than assuming it is shared', () => {
    // A missing column means the select list is wrong, and defaulting to
    // 'household' would render somebody's private entry as a shared one — a
    // disclosure produced by being helpful about a bug.
    const { visibility: _omitted, ...withoutVisibility } = row;
    expect(() => toExpense(withoutVisibility, membersById)).toThrow(/visibility/);
  });

  it('says how an entry arrived, and refuses a way we do not know', () => {
    expect(toExpense(row, membersById).capturedVia).toBe('typed');
    expect(toExpense({ ...row, captured_via: 'rule' }, membersById).capturedVia).toBe('rule');
    expect(() => toExpense({ ...row, captured_via: 'telepathy' }, membersById)).toThrow(/not one of/);
  });

  it('refuses a visibility we do not know', () => {
    expect(() => toExpense({ ...row, visibility: 'secret' }, membersById)).toThrow(/not one of/);
  });

  it('refuses a payment method we do not know', () => {
    expect(() => toExpense({ ...row, method: 'crypto' }, membersById)).toThrow(/not one of/);
  });

  it('refuses a row whose member is not in the household', () => {
    expect(() => toExpense({ ...row, member_id: 'someone-else' }, membersById)).toThrow(
      /not in this household/,
    );
  });

  it('refuses a missing field rather than producing a half-built object', () => {
    const { currency, ...withoutCurrency } = row;
    void currency;
    expect(() => toExpense(withoutCurrency, membersById)).toThrow(/currency/);
  });
});

describe('toMember', () => {
  it('maps status to a boolean the UI can read', () => {
    expect(toMember({ id: 'm-1', display_name: 'Meera', colour: 'c2', status: 'archived' })).toEqual(
      { id: 'm-1', displayName: 'Meera', colour: 'c2', isArchived: true },
    );
  });

  it('refuses a colour that is not a token name', () => {
    expect(() => toMember({ id: 'm-1', display_name: 'Meera', colour: '#0D7466', status: 'active' })).toThrow(
      /not one of/,
    );
  });
});

describe('toHousehold', () => {
  it('maps the fields the screen needs', () => {
    expect(
      toHousehold({
        id: 'h-1',
        name: 'Demo household',
        kind: 'demo',
        base_currency: 'INR',
        display_currency: 'INR',
        fy_start_month: 4,
        fire_multiplier: '30.00',
        fire_inflation_pct: '7.00',
        fire_years_ahead: 15,
        fire_return_pct: '8.50',
        fire_step_up_pct: '5.00',
        fire_monthly_contribution_minor: 1500000,
        cover_dependency_years: 15,
      }),
    ).toEqual({
      id: 'h-1',
      name: 'Demo household',
      kind: 'demo',
      fire: {
        multiplier: '30.00',
        inflationPct: '7.00',
        yearsAhead: 15,
        returnPct: '8.50',
        stepUpPct: '5.00',
        monthlyContributionMinor: 1_500_000n,
      },
      baseCurrency: 'INR',
      displayCurrency: 'INR',
      fyStartMonth: 4,
      createdOn: null,
      coverDependencyYears: 15,
    });
  });

  it('reads ten years of dependency where the column is not there yet, rather than failing the load', () => {
    const row = { id: 'h-1', name: 'x', kind: 'demo', base_currency: 'INR', display_currency: 'INR', fy_start_month: 4 };
    expect(toHousehold(row).coverDependencyYears).toBe(10);
  });

  it('carries the day it was created, in IST, to tell two of one name apart', () => {
    const base = {
      id: 'h-1',
      name: 'Demo household',
      kind: 'demo',
      base_currency: 'INR',
      display_currency: 'INR',
      fy_start_month: 4,
    };
    // 22:00 UTC on the 6th is 03:30 on the 7th in Kolkata.
    expect(toHousehold({ ...base, created_at: '2026-09-06T22:00:00Z' }).createdOn).toBe('2026-09-07');
    expect(toHousehold({ ...base, created_at: 'not a date' }).createdOn).toBeNull();
    expect(toHousehold(base).createdOn).toBeNull();
  });
});

describe('embedded relations', () => {
  const household = {
    id: 'h-1',
    name: 'Demo household',
    kind: 'demo',
    base_currency: 'INR',
    display_currency: 'INR',
    fy_start_month: 4,
  };

  it('accepts an embedded household as an object', () => {
    expect(toHousehold(household).id).toBe('h-1');
  });

  it('accepts it as a single-element array too', () => {
    expect(toHousehold([household]).id).toBe('h-1');
  });
});

describe('toInstrument', () => {
  const row = {
    id: 'i-1',
    name: 'US index ETF',
    kind: 'etf',
    symbol: 'VOO',
    currency: 'USD',
    exposure_currency: 'USD',
    is_foreign_asset: true,
    status: 'active',
  };

  it('keeps currency and exposure currency apart', () => {
    // An Indian feeder fund: bought in rupees, tracking dollars, and NOT a
    // foreign asset for tax. Collapsing these two fields would lose that.
    const feeder = toInstrument({
      ...row,
      name: 'Indian feeder fund',
      kind: 'mutual_fund',
      currency: 'INR',
      exposure_currency: 'USD',
      is_foreign_asset: false,
    });
    expect(feeder.currency).toBe('INR');
    expect(feeder.exposureCurrency).toBe('USD');
    expect(feeder.isForeignAsset).toBe(false);
  });

  it('maps a directly held foreign asset', () => {
    const direct = toInstrument(row);
    expect(direct.currency).toBe('USD');
    expect(direct.exposureCurrency).toBe('USD');
    expect(direct.isForeignAsset).toBe(true);
  });

  it('refuses a foreign-asset flag that is not a boolean', () => {
    expect(() => toInstrument({ ...row, is_foreign_asset: 'yes' })).toThrow(/is_foreign_asset/);
  });
});

describe('toValuation', () => {
  const row = {
    id: 'v-1',
    holding_id: 'h-1',
    as_of_date: '2026-08-31',
    quantity: '12.50000000',
    value_minor: 715000,
    currency: 'USD',
    source: 'manual',
    note: null,
  };

  it('keeps a fractional quantity exact, as a string', () => {
    const v = toValuation({ ...row, quantity: '12.34567891' });
    // 12.34567891 is not representable exactly as a double; the string is.
    expect(v.quantity).toBe('12.34567891');
  });

  it('refuses a quantity that arrived as a number', () => {
    // A number here means something upstream already rounded it.
    expect(() => toValuation({ ...row, quantity: 12.3456789 })).toThrow(/fractional share/);
  });

  it('maps the value as minor units in its own currency', () => {
    const v = toValuation(row);
    expect(v.amount).toEqual({ minor: 715000n, currency: 'USD' });
    expect(v.date).toBe('2026-08-31');
    expect(v.source).toBe('manual');
  });

  it('refuses a source we do not know', () => {
    expect(() => toValuation({ ...row, source: 'guessed' })).toThrow(/not one of/);
  });
});

describe('toHolding', () => {
  const ravi2: Member = { id: 'm-1', displayName: 'Ravi', colour: 'c1', isArchived: false };
  const members = new Map<string, Member>([[ravi2.id, ravi2]]);
  const instruments = new Map([
    [
      'i-1',
      toInstrument({
        id: 'i-1',
        name: 'US index ETF',
        kind: 'etf',
        symbol: 'VOO',
        currency: 'USD',
        exposure_currency: 'USD',
        is_foreign_asset: true,
        status: 'active',
      }),
    ],
  ]);

  const row = {
    id: 'h-1',
    household_id: 'hh-1',
    member_id: 'm-1',
    instrument_id: 'i-1',
    quantity: '12.50000000',
    cost_minor: 620000,
    opened_on: '2026-02-14',
    status: 'active',
    visibility: 'household',
    earmark: 'none',
  };

  it('joins member and instrument from what the household already loaded', () => {
    const holding = toHolding(row, members, instruments);
    expect(holding.member.displayName).toBe('Ravi');
    expect(holding.instrument.symbol).toBe('VOO');
    expect(holding.quantity).toBe('12.50000000');
    expect(holding.cost).toEqual({ minor: 620000n, currency: 'USD' });
    expect(holding.openedOn).toBe('2026-02-14');
  });

  it('carries the day a holding was archived, in IST, so its past is not rewritten', () => {
    expect(toHolding(row, members, instruments).archivedOn).toBeNull();
    // 20:00 UTC on the 14th is 01:30 on the 15th in India.
    expect(
      toHolding(
        { ...row, status: 'archived', archived_at: '2026-06-14T20:00:00+00:00' },
        members,
        instruments,
      ).archivedOn,
    ).toBe('2026-06-15');
  });

  it('refuses an instrument from outside the household', () => {
    // The composite foreign key makes this impossible in the database. The
    // guard is here because the mapper must not invent a holding either way.
    expect(() => toHolding({ ...row, instrument_id: 'somewhere-else' }, members, instruments)).toThrow(
      /not in this household/,
    );
  });

  it('carries visibility, which the mapper used to drop on the floor', () => {
    // The column existed from the first migration and was never read, so a
    // personal holding arrived looking like a household one and no holding
    // could be marked private at all.
    expect(toHolding(row, members, instruments).visibility).toBe('household');
    expect(
      toHolding({ ...row, visibility: 'personal' }, members, instruments).visibility,
    ).toBe('personal');
  });

  it('refuses a visibility it does not recognise rather than guessing household', () => {
    expect(() => toHolding({ ...row, visibility: 'secret' }, members, instruments)).toThrow();
  });

  it('reads cost as null when there is none', () => {
    expect(toHolding({ ...row, cost_minor: null }, members, instruments).cost).toBeNull();
  });

  it('names no cost account when the row names none', () => {
    expect(toHolding(row, members, instruments).costAccountId).toBeNull();
  });

  it('reads the account the opening cost was paid from when it is in the instrument currency', () => {
    expect(toHolding({ ...row, cost_account_id: 'a-1', cost_account_currency: 'USD' }, members, instruments).costAccountId).toBe('a-1');
  });

  it('does not read an account in another currency than the instrument: nothing counts it, so it is not shown as named', () => {
    expect(toHolding({ ...row, cost_account_id: 'a-1', cost_account_currency: 'INR' }, members, instruments).costAccountId).toBeNull();
  });

  it('refuses a cost account named without its currency', () => {
    expect(() => toHolding({ ...row, cost_account_id: 'a-1', cost_account_currency: null }, members, instruments)).toThrow(/without its currency/);
  });

  describe('the balance a statement reported', () => {
    it('is null on a holding nobody imported, which is nearly all of them', () => {
      expect(toHolding(row, members, instruments).stated).toBeNull();
      expect(
        toHolding(
          { ...row, stated_quantity: null, stated_as_at: null, stated_source_batch_id: null },
          members,
          instruments,
        ).stated,
      ).toBeNull();
    });

    it('carries the units as a string, the date, and the import that said so', () => {
      const stated = toHolding(
        {
          ...row,
          stated_quantity: '4013.73000000',
          stated_as_at: '2026-09-30',
          stated_source_batch_id: 'b-1',
        },
        members,
        instruments,
      ).stated;
      expect(stated).toEqual({
        quantity: '4013.73000000',
        asOf: '2026-09-30',
        sourceBatchId: 'b-1',
        averagePrice: null,
      });
    });

    it('carries the broker’s average price with its currency, as a decimal string and beside the balance it was stated with', () => {
      const stated = toHolding(
        { ...row, stated_quantity: '25.00000000', stated_as_at: '2026-11-19', stated_average_price: '1520.500000', stated_average_price_currency: 'INR' },
        members,
        instruments,
      ).stated;
      expect(stated?.averagePrice).toEqual({ price: '1520.500000', currency: 'INR' });
    });

    it('refuses a price with no currency, since it would not say what it is a price in', () => {
      expect(() => toHolding({ ...row, stated_quantity: '25.00000000', stated_as_at: '2026-11-19', stated_average_price: '1520.5' }, members, instruments)).toThrow(/currency/);
    });

    it('does not need an import to have said it', () => {
      expect(
        toHolding(
          { ...row, stated_quantity: '10.00000000', stated_as_at: '2026-09-30' },
          members,
          instruments,
        ).stated?.sourceBatchId,
      ).toBeNull();
    });

    it('refuses a balance with no date rather than valuing on one that will age', () => {
      // The database has a check for this. The mapper is the second line, and
      // the first one a self-hosted instance without the migration would meet.
      expect(() =>
        toHolding({ ...row, stated_quantity: '10.00000000', stated_as_at: null }, members, instruments),
      ).toThrow(/stated/);
    });
  });
});

describe('household kind', () => {
  const real = {
    id: 'h-2',
    name: 'Our household',
    kind: 'real',
    base_currency: 'INR',
    display_currency: 'INR',
    fy_start_month: 4,
  };

  it('carries demo through, because a badge depends on it', () => {
    expect(toHousehold({ ...real, kind: 'demo' }).kind).toBe('demo');
  });

  it('carries real through', () => {
    expect(toHousehold(real).kind).toBe('real');
  });

  it('falls back to the common assumptions when a row predates the columns', () => {
    // A household row read by an older client, or before the migration ran.
    // Defaults rather than a throw: the FIRE card is not worth failing a whole
    // screen load over, and the household row itself carries the same numbers.
    const household = toHousehold({
      id: 'h-2',
      name: 'Old household',
      kind: 'real',
      base_currency: 'INR',
      display_currency: 'INR',
      fy_start_month: 4,
    });
    // The projection's inputs too, so a database that has not had their migration yet still loads, with
    // no growth, a flat contribution and nothing put in: a projection that assumes the least, and so
    // reaches nothing the household has not put there.
    expect(household.fire).toEqual({
      multiplier: '25',
      inflationPct: '6',
      yearsAhead: 10,
      returnPct: '0',
      stepUpPct: '0',
      monthlyContributionMinor: 0n,
    });
  });

  it('refuses a kind it does not know rather than guessing', () => {
    // Guessing would mean either badging real money as play money, or failing
    // to badge play money as play money. Both are the mistake §423 exists to
    // prevent, so neither is a safe default.
    expect(() => toHousehold({ ...real, kind: 'sandbox' })).toThrow(/not one of/);
  });
});

describe('toFixedIncomeTerms', () => {
  const row = {
    holding_id: 'h-1',
    household_id: 'hh-1',
    kind: 'deposit',
    principal_minor: '10000000',
    currency: 'INR',
    rate_pct: '7.500',
    start_date: '2025-10-01',
    maturity_date: '2026-10-01',
    compounding: 'yearly',
    coupon_frequency: null,
    rating: null,
    auto_renew: true,
    renewal_rate_pct: null,
    institution: 'HDFC Bank',
    account_last4: '1234',
    note: null,
  };

  it('reads the principal as money and the rate as the text it came as', () => {
    const terms = toFixedIncomeTerms(row);
    expect(terms.principal).toEqual({ minor: 10000000n, currency: 'INR' });
    expect(terms.ratePct).toBe('7.500');
    expect(terms.compounding).toBe('yearly');
    expect(terms.couponFrequency).toBeNull();
    expect(terms.autoRenew).toBe(true);
    expect(terms.institution).toBe('HDFC Bank');
  });

  it('names no account when the row names none', () => {
    const terms = toFixedIncomeTerms(row);
    expect(terms.paidVia).toBeNull();
    expect(terms.payoutAccountId).toBeNull();
  });

  it('reads the account the principal was paid from: the principal itself when the account is in its currency', () => {
    const terms = toFixedIncomeTerms({ ...row, account_id: 'a-1', account_currency: 'INR', account_amount_minor: null });
    expect(terms.paidVia).toEqual({ accountId: 'a-1', amount: { minor: 10000000n, currency: 'INR' } });
  });

  it('reads what left a rupee account for a deposit in dollars, in rupees', () => {
    const terms = toFixedIncomeTerms({ ...row, currency: 'USD', principal_minor: '10000', account_id: 'a-1', account_currency: 'INR', account_amount_minor: '850000' });
    expect(terms.paidVia).toEqual({ accountId: 'a-1', amount: { minor: 850000n, currency: 'INR' } });
  });

  it('reads the account the payout is paid into', () => {
    expect(toFixedIncomeTerms({ ...row, payout_account_id: 'a-2' }).payoutAccountId).toBe('a-2');
  });

  it('refuses an account named without its currency, rather than guess one', () => {
    expect(() => toFixedIncomeTerms({ ...row, account_id: 'a-1', account_currency: null })).toThrow(/without its currency/);
  });

  it('refuses a rate that is a double, which has already lost its digits', () => {
    expect(() => toFixedIncomeTerms({ ...row, rate_pct: 7.5 })).toThrow();
    expect(() => toFixedIncomeTerms({ ...row, rate_pct: 'seven' })).toThrow(/percentage/);
  });

  it('refuses a compounding it does not know rather than guess one', () => {
    expect(() => toFixedIncomeTerms({ ...row, compounding: 'daily' })).toThrow();
  });

  it("reads a bond's repay mode, and reads an unset one as null, which means payout", () => {
    expect(toFixedIncomeTerms({ ...row, repay_mode: 'cumulative' }).repayMode).toBe('cumulative');
    expect(toFixedIncomeTerms({ ...row, repay_mode: 'payout' }).repayMode).toBe('payout');
    expect(toFixedIncomeTerms({ ...row, repay_mode: null }).repayMode).toBeNull();
    expect(toFixedIncomeTerms(row).repayMode).toBeNull();
  });

  it('refuses a repay mode it does not know rather than guess one', () => {
    expect(() => toFixedIncomeTerms({ ...row, repay_mode: 'monthly' })).toThrow();
  });

  it('refuses a kind that is neither a deposit nor a bond', () => {
    expect(() => toFixedIncomeTerms({ ...row, kind: 'ppf' })).toThrow();
  });
});

describe('toDepositRenewal', () => {
  it('reads a later term as the bank stated it', () => {
    const renewal = toDepositRenewal({
      id: 'r-1',
      holding_id: 'h-1',
      start_date: '2026-10-01',
      maturity_date: '2027-10-01',
      principal_minor: '10750000',
      currency: 'INR',
      rate_pct: '7.000',
      compounding: 'yearly',
      note: null,
    });
    expect(renewal.principal).toEqual({ minor: 10750000n, currency: 'INR' });
    expect(renewal.ratePct).toBe('7.000');
    expect(renewal.start).toBe('2026-10-01');
  });
});

describe('toRatingChange', () => {
  const row = {
    id: 'rc-1',
    seq: 7,
    holding_id: 'h-1',
    from_rating: 'CRISIL AA',
    to_rating: 'CRISIL A',
    changed_on: '2026-08-01',
  };

  it('reads a change from what it was to what it is', () => {
    expect(toRatingChange(row)).toEqual({
      id: 'rc-1',
      seq: 7,
      holdingId: 'h-1',
      from: 'CRISIL AA',
      to: 'CRISIL A',
      changedOn: '2026-08-01',
    });
  });

  it('reads a first rating and a removed one, which are a null on one side', () => {
    expect(toRatingChange({ ...row, from_rating: null }).from).toBeNull();
    expect(toRatingChange({ ...row, to_rating: null }).to).toBeNull();
  });

  it('reads the order as a number, however the database sent it', () => {
    expect(toRatingChange({ ...row, seq: '12' }).seq).toBe(12);
    expect(() => toRatingChange({ ...row, seq: 'later' })).toThrow();
  });

  it('refuses a date that is not one', () => {
    expect(() => toRatingChange({ ...row, changed_on: 'yesterday' })).toThrow();
  });
});

describe('earmark and scheme', () => {
  const ravi: Member = { id: 'm-1', displayName: 'Ravi', colour: 'c1', isArchived: false };
  const base = {
    id: 'i-1',
    name: 'Emergency FD',
    kind: 'deposit',
    currency: 'INR',
    exposure_currency: 'INR',
    is_foreign_asset: false,
    status: 'active',
  };
  const holdingRow = {
    id: 'h-1',
    household_id: 'hh-1',
    member_id: 'm-1',
    instrument_id: 'i-1',
    quantity: '1.00000000',
    cost_minor: '30000000',
    status: 'active',
    visibility: 'household',
    earmark: 'emergency',
  };

  it('reads a scheme on a deposit and null where there is none', () => {
    expect(toInstrument({ ...base, scheme: 'ssy' }).scheme).toBe('ssy');
    expect(toInstrument({ ...base, scheme: null }).scheme).toBeNull();
    expect(toInstrument(base).scheme).toBeNull();
  });

  it('refuses a scheme it does not know', () => {
    expect(() => toInstrument({ ...base, scheme: 'epf' })).toThrow(MalformedRowError);
  });

  it('reads an earmark onto the holding', () => {
    const instruments = new Map([['i-1', toInstrument(base)]]);
    const holding = toHolding(holdingRow, new Map([[ravi.id, ravi]]), instruments);
    expect(holding.earmark).toBe('emergency');
  });

  it('refuses a holding with no earmark, rather than reading it as none', () => {
    // The corpus leaves out what is earmarked. A row that arrived without the column would be counted
    // as retirement money, which is the overstatement this exists to stop.
    const instruments = new Map([['i-1', toInstrument(base)]]);
    const { earmark: _omitted, ...without } = holdingRow;
    expect(() => toHolding(without, new Map([[ravi.id, ravi]]), instruments)).toThrow(MalformedRowError);
  });

  it('refuses an earmark it does not know', () => {
    const instruments = new Map([['i-1', toInstrument(base)]]);
    expect(() =>
      toHolding({ ...holdingRow, earmark: 'holiday' }, new Map([[ravi.id, ravi]]), instruments),
    ).toThrow(MalformedRowError);
  });
});

describe('property rows', () => {
  const meera: Member = { id: 'm-9', displayName: 'Meera', colour: 'c2', isArchived: false, role: null };
  const members = new Map([[meera.id, meera]]);
  const row = {
    id: 'p-1',
    member_id: 'm-9',
    kind: 'apartment',
    label: 'House',
    currency: 'INR',
    purchase_date: '2019-03-01',
    purchase_cost_minor: '420000000',
    stamp_duty_minor: '29400000',
    registration_minor: '0',
    co_owner_share_pct: '50.00',
    is_self_occupied: true,
    linked_liability_id: null,
    visibility: 'household',
    status: 'active',
    archived_at: null,
    note: null,
  };

  it('reads a property with its three amounts in its own currency', () => {
    const property = toProperty(row, members);
    expect(property.purchaseCost).toEqual({ minor: 420_000_000n, currency: 'INR' });
    expect(property.stampDuty).toEqual({ minor: 29_400_000n, currency: 'INR' });
    expect(property.registration).toEqual({ minor: 0n, currency: 'INR' });
    expect(property.member).toBe(meera);
    expect(property.isSelfOccupied).toBe(true);
    expect(property.isArchived).toBe(false);
  });

  it('says a share as a person does: 50.00 is 50, 100.00 is 100, 33.30 is 33.3', () => {
    expect(toProperty(row, members).sharePct).toBe('50');
    expect(toProperty({ ...row, co_owner_share_pct: '100.00' }, members).sharePct).toBe('100');
    expect(toProperty({ ...row, co_owner_share_pct: '33.30' }, members).sharePct).toBe('33.3');
    expect(toProperty({ ...row, co_owner_share_pct: '33.33' }, members).sharePct).toBe('33.33');
  });

  it('refuses a kind it does not know, a member that is not here, and an amount that is not a number', () => {
    expect(() => toProperty({ ...row, kind: 'castle' }, members)).toThrow(MalformedRowError);
    expect(() => toProperty({ ...row, member_id: 'elsewhere' }, members)).toThrow(MalformedRowError);
    expect(() => toProperty({ ...row, purchase_cost_minor: 'lots' }, members)).toThrow(MalformedRowError);
  });

  it('reads archived from the status, and the day it was archived in IST', () => {
    expect(toProperty({ ...row, status: 'archived' }, members).isArchived).toBe(true);
    // 20:00 UTC on the 31st is 01:30 IST on 1 November.
    expect(toProperty({ ...row, status: 'archived', archived_at: '2026-10-31T20:00:00Z' }, members).archivedOn).toBe('2026-11-01');
    expect(toProperty(row, members).archivedOn).toBeNull();
  });

  const work = {
    id: 'w-1',
    property_id: 'p-1',
    currency: 'INR',
    work_date: '2022-11-10',
    description: 'Modular kitchen',
    amount_minor: '28000000',
    is_capital: true,
    voided_at: null,
  };

  it('reads work, capital or a repair, and whether it was voided', () => {
    expect(toPropertyImprovement(work)).toMatchObject({
      date: '2022-11-10',
      amount: { minor: 28_000_000n, currency: 'INR' },
      isCapital: true,
      isVoided: false,
    });
    expect(toPropertyImprovement({ ...work, is_capital: false, voided_at: '2026-01-01T00:00:00Z' })).toMatchObject({
      isCapital: false,
      isVoided: true,
    });
  });

  it('reads a valuation and the basis it came from, and refuses a basis it does not know', () => {
    const valuation = {
      id: 'v-1',
      property_id: 'p-1',
      currency: 'INR',
      as_of_date: '2026-08-12',
      value_minor: '640000000',
      basis: 'broker',
      note: null,
    };
    expect(toPropertyValuation(valuation)).toMatchObject({
      asOf: '2026-08-12',
      value: { minor: 640_000_000n, currency: 'INR' },
      basis: 'broker',
    });
    expect(() => toPropertyValuation({ ...valuation, basis: 'guess' })).toThrow(MalformedRowError);
  });
});

describe('retirement rows', () => {
  const instrument = {
    id: 'i-9',
    name: 'PPF',
    kind: 'retirement',
    symbol: null,
    isin: null,
    currency: 'INR',
    exposure_currency: 'INR',
    is_foreign_asset: false,
    status: 'active',
    retirement_type: 'ppf',
  };

  it('reads a retirement instrument with its type, and null for anything else', () => {
    expect(toInstrument(instrument)).toMatchObject({ kind: 'retirement', retirementType: 'ppf' });
    expect(toInstrument({ ...instrument, kind: 'mutual_fund', retirement_type: null }).retirementType).toBeNull();
    expect(toInstrument({ ...instrument, kind: 'mutual_fund', retirement_type: undefined }).retirementType).toBeNull();
  });

  it('refuses a type it does not know', () => {
    expect(() => toInstrument({ ...instrument, retirement_type: 'nsc' })).toThrow(MalformedRowError);
  });

  const account = {
    holding_id: 'h-1',
    institution: 'SBI',
    account_last4: '1234',
    opening_date: '2025-03-31',
    opening_balance_minor: '10000000',
    currency: 'INR',
    note: null,
  };

  it('reads a PPF account with its opening balance in its own currency, and as at a day', () => {
    expect(toPpfAccount(account)).toEqual({
      holdingId: 'h-1',
      institution: 'SBI',
      accountLast4: '1234',
      openingDate: '2025-03-31',
      openingBalance: { minor: 10_000_000n, currency: 'INR' },
      openedOn: null,
      note: null,
    });
    expect(() => toPpfAccount({ ...account, opening_balance_minor: 'lots' })).toThrow(MalformedRowError);
    expect(() => toPpfAccount({ ...account, opening_date: '31/03/2025' })).toThrow(MalformedRowError);
  });

  it('reads the day it was opened where one was said, and none where it was not', () => {
    expect(toPpfAccount({ ...account, opened_on: '2015-08-10' }).openedOn).toBe('2015-08-10');
    expect(toPpfAccount({ ...account, opened_on: null }).openedOn).toBeNull();
    expect(() => toPpfAccount({ ...account, opened_on: '10/08/2015' })).toThrow(MalformedRowError);
  });

  const entry = {
    id: 'e-1',
    holding_id: 'h-1',
    entry_date: '2025-04-04',
    amount_minor: '15000000',
    currency: 'INR',
    note: null,
    voided_at: null,
  };

  it('reads a payment and a withdrawal, and whether it was voided', () => {
    expect(toPpfEntry(entry)).toMatchObject({ date: '2025-04-04', amount: { minor: 15_000_000n, currency: 'INR' }, isVoided: false });
    expect(toPpfEntry({ ...entry, amount_minor: '-5000000', voided_at: '2026-01-01T00:00:00Z' })).toMatchObject({
      amount: { minor: -5_000_000n },
      isVoided: true,
    });
  });

  it('reads the account a payment was paid from, or none', () => {
    expect(toPpfEntry(entry).paidVia).toBeNull();
    expect(toPpfEntry({ ...entry, account_id: 'a-1' }).paidVia).toEqual({ accountId: 'a-1', amount: { minor: 15_000_000n, currency: 'INR' } });
    // A withdrawal is money paid into the account: the account's figure is what reached it, never a negative.
    expect(toPpfEntry({ ...entry, amount_minor: '-5000000', account_id: 'a-1' }).paidVia?.amount.minor).toBe(5_000_000n);
  });

  it('reads a notified rate as text, to three places, however it arrives', () => {
    expect(toSchemeRate({ scheme: 'ppf', effective_from: '2020-04-01', rate_pct: '7.100' }).ratePct).toBe('7.100');
    expect(toSchemeRate({ scheme: 'ppf', effective_from: '2020-04-01', rate_pct: 7.1 }).ratePct).toBe('7.100');
    expect(() => toSchemeRate({ scheme: 'nsc', effective_from: '2020-04-01', rate_pct: '7.100' })).toThrow(MalformedRowError);
  });
});

describe('toRecurringRule', () => {
  const rule = {
    id: 'r-1',
    household_id: 'h-1',
    name: 'Electricity',
    category_id: 'c-1',
    member_id: 'm-1',
    amount_minor: '320000',
    currency: 'INR',
    cadence: 'monthly',
    due_day: 5,
    next_due: '2026-12-05',
    payee: null,
    method: 'auto_debit',
    visibility: 'household',
    auto_post: true,
    reminder_days: 2,
    status: 'active',
  };

  it('maps a rule with its amount in minor units and the day it next falls due', () => {
    const mapped = toRecurringRule(rule);
    expect(mapped.amount).toEqual({ minor: 320000n, currency: 'INR' });
    expect(mapped.cadence).toBe('monthly');
    expect(mapped.dueDay).toBe(5);
    expect(mapped.nextDue).toBe('2026-12-05');
    expect(mapped.method).toBe('auto_debit');
    expect(mapped.payee).toBeNull();
    expect(mapped.autoPost).toBe(true);
  });

  it('refuses a cadence or a status it does not know, rather than guessing one', () => {
    expect(() => toRecurringRule({ ...rule, cadence: 'fortnightly' })).toThrow(/not one of/);
    expect(() => toRecurringRule({ ...rule, status: 'deleted' })).toThrow(/not one of/);
  });
});

describe('the account a purchase or a sale names', () => {
  const lot = {
    id: 'l-1',
    holding_id: 'h-1',
    acquired_on: '2026-10-15',
    quantity: '5',
    cost_minor: '10000',
    currency: 'USD',
    kind: 'purchase',
    note: null,
  };
  const sale = {
    id: 'd-1',
    holding_id: 'h-1',
    disposed_on: '2026-10-25',
    quantity: '2',
    proceeds_minor: '5000',
    currency: 'USD',
    kind: 'sale',
    note: null,
  };

  it('is none when the row names none', () => {
    expect(toLot({ ...lot, account_id: null, account_currency: null, account_amount_minor: null }).paidVia).toBeNull();
    expect(toDisposal(sale).paidVia).toBeNull();
  });

  it("is the cost itself when the account is in the lot's own currency", () => {
    const row = { ...lot, currency: 'INR', cost_minor: '700000', account_id: 'a-1', account_currency: 'INR', account_amount_minor: null };
    expect(toLot(row).paidVia).toEqual({ accountId: 'a-1', amount: { minor: 700_000n, currency: 'INR' } });
  });

  it("is what left the account, in the account's currency, when that is not the lot's", () => {
    const row = { ...lot, account_id: 'a-2', account_currency: 'INR', account_amount_minor: '850000' };
    expect(toLot(row).paidVia).toEqual({ accountId: 'a-2', amount: { minor: 850_000n, currency: 'INR' } });
    expect(toLot(row).cost).toEqual({ minor: 10_000n, currency: 'USD' });
    expect(toDisposal({ ...sale, account_id: 'a-2', account_currency: 'INR', account_amount_minor: '400000' }).paidVia).toEqual({
      accountId: 'a-2',
      amount: { minor: 400_000n, currency: 'INR' },
    });
  });

  it('refuses a row that names an account without saying its currency', () => {
    expect(() => toLot({ ...lot, account_id: 'a-1', account_currency: null, account_amount_minor: null })).toThrow(MalformedRowError);
  });
});
