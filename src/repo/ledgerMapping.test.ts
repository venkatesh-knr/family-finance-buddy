import { describe, expect, it } from 'vitest';
import { MalformedRowError } from '../lib/guards.ts';
import { toAccount, toAccountBalance, toCardPaymentDue, toCashReserve, toCredit, toLoanPayment, toPrivateClose, toIncomeRule, toMoneyTotals, toTaxInput, toTransfer, toYearlyIncomeTotals } from './ledgerMapping.ts';

/**
 * The mapping from the ledger's rows to the app's vocabulary (docs/design/ledger-income.md section 12). Rows are as PostgREST returns them:
 * money arrives as text because the columns are selected `::text`, so a figure too large for JSON survives intact.
 */

const account = {
  id: 'a-1',
  household_id: 'h-1',
  member_id: 'm-1',
  name: 'HDFC savings',
  institution: 'HDFC Bank',
  type: 'savings',
  currency: 'INR',
  account_last4: '4821',
  is_foreign: false,
  opened_on: '2019-04-01',
  status: 'active',
};

const credit = {
  id: 'c-1',
  household_id: 'h-1',
  member_id: 'm-1',
  account_id: 'a-1',
  category: 'salary',
  amount_minor: '14200000',
  currency: 'INR',
  credit_date: '2026-10-01',
  visibility: 'personal',
  source: 'typed',
  recurring_rule_id: null,
  due_date: null,
  payer: 'Acme Ltd',
  note: null,
  voided_at: null,
};

describe('toAccount', () => {
  it('maps a row, keeping the last four characters and no more', () => {
    expect(toAccount(account)).toEqual({
      id: 'a-1',
      householdId: 'h-1',
      memberId: 'm-1',
      name: 'HDFC savings',
      institution: 'HDFC Bank',
      type: 'savings',
      currency: 'INR',
      last4: '4821',
      isForeign: false,
      openedOn: '2019-04-01',
      isArchived: false,
      archivedOn: null,
    });
  });

  it('reads the day an account was archived, in India', () => {
    expect(toAccount({ ...account, status: 'archived', archived_at: '2026-10-31T20:30:00Z' })).toMatchObject({ isArchived: true, archivedOn: '2026-11-01' });
  });

  it('reads an archived account as archived, and a card as a card', () => {
    expect(toAccount({ ...account, status: 'archived', type: 'card' })).toMatchObject({ isArchived: true, type: 'card' });
  });

  it('refuses a type we do not know: cash is not an account', () => {
    expect(() => toAccount({ ...account, type: 'cash' })).toThrow(MalformedRowError);
  });

  it('reads no visibility: every account is the household’s', () => {
    expect(toAccount(account)).not.toHaveProperty('visibility');
  });
});

describe('a card that closes on its statement date (card-cycles.md)', () => {
  it('reads the cycle of an account, and an account at month end, or one the database sends no cycle for, has none to say', () => {
    expect(toAccount({ ...account, type: 'card', cycle_ends: 'statement' })).toMatchObject({ type: 'card', cycleEnds: 'statement' });
    expect(toAccount({ ...account, cycle_ends: 'month_end' })).not.toHaveProperty('cycleEnds');
    expect(toAccount(account)).not.toHaveProperty('cycleEnds');
  });

  it('refuses a cycle that is neither', () => {
    expect(() => toAccount({ ...account, cycle_ends: 'weekly' })).toThrow(MalformedRowError);
  });

  it('reads the EMI figures of a card’s due, exactly, and none for a balance that has none', () => {
    const row = { id: 'b-1', household_id: 'h-1', account_id: 'a-1', as_at: '2026-10-17', balance_minor: '2864000', currency: 'INR', source: 'statement', note: null };
    expect(toAccountBalance({ ...row, emi_converted_minor: '6000000', emi_principal_minor: '500000' })).toMatchObject({ emiConvertedMinor: 6_000_000n, emiPrincipalMinor: 500_000n });
    expect(toAccountBalance({ ...row, emi_converted_minor: '0', emi_principal_minor: '0' })).not.toHaveProperty('emiConvertedMinor');
    expect(toAccountBalance(row)).not.toHaveProperty('emiPrincipalMinor');
  });
});

describe('toAccountBalance', () => {
  const row = { id: 'b-1', household_id: 'h-1', account_id: 'a-1', as_at: '2026-10-31', balance_minor: '22038000', currency: 'INR', source: 'typed', note: null };

  it('maps a balance as money in the account’s currency', () => {
    expect(toAccountBalance(row)).toMatchObject({ accountId: 'a-1', asAt: '2026-10-31', source: 'typed' });
    expect(toAccountBalance(row).balance).toEqual({ minor: 22_038_000n, currency: 'INR' });
  });

  it('keeps an overdrawn balance negative', () => {
    expect(toAccountBalance({ ...row, balance_minor: '-150000' }).balance.minor).toBe(-150_000n);
  });

  it('refuses a source we do not know, and a timestamp where a date belongs', () => {
    expect(() => toAccountBalance({ ...row, source: 'guess' })).toThrow(MalformedRowError);
    expect(() => toAccountBalance({ ...row, as_at: '2026-10-31T00:00:00Z' })).toThrow(MalformedRowError);
  });
});

describe('toCredit', () => {
  it('maps a credit with its category, its date and money as minor units', () => {
    const mapped = toCredit(credit);
    expect(mapped).toMatchObject({ id: 'c-1', category: 'salary', accountId: 'a-1', date: '2026-10-01', visibility: 'personal', source: 'typed', payer: 'Acme Ltd', isVoided: false });
    expect(mapped.amount).toEqual({ minor: 14_200_000n, currency: 'INR' });
  });

  it('reads a credit confirmed from a rule as one, with the rule and the due date it answers', () => {
    const mapped = toCredit({ ...credit, source: 'rule', recurring_rule_id: 'r-1', due_date: '2026-10-01' });
    expect(mapped).toMatchObject({ source: 'rule', ruleId: 'r-1', dueDate: '2026-10-01' });
  });

  it('reads a credit with no account as null: accounts are optional and it still counts as came in (LI-I4)', () => {
    expect(toCredit({ ...credit, account_id: null }).accountId).toBeNull();
  });

  it('reads a voided credit as voided', () => {
    expect(toCredit({ ...credit, voided_at: '2026-10-02T04:00:00Z' }).isVoided).toBe(true);
  });

  it('LI-I1 — refuses a category outside the seven, and never guesses', () => {
    expect(() => toCredit({ ...credit, category: 'bonus' })).toThrow(MalformedRowError);
  });

  it('refuses an amount that could not have survived JSON intact, and a fractional one', () => {
    expect(() => toCredit({ ...credit, amount_minor: 1e21 })).toThrow(MalformedRowError);
    expect(() => toCredit({ ...credit, amount_minor: '100.5' })).toThrow(MalformedRowError);
  });

  it('refuses a row with no visibility at all', () => {
    expect(() => toCredit({ ...credit, visibility: null })).toThrow(MalformedRowError);
  });
});

describe('toTransfer', () => {
  const row = {
    id: 't-1',
    household_id: 'h-1',
    from_account_id: 'a-1',
    to_account_id: 'a-3',
    transfer_date: '2026-10-10',
    amount_minor: '1824000',
    currency: 'INR',
    source: 'typed',
    note: 'card payment',
    voided_at: null,
  };

  it('maps a move between two accounts', () => {
    const mapped = toTransfer(row);
    expect(mapped).toMatchObject({ fromAccountId: 'a-1', toAccountId: 'a-3', date: '2026-10-10', note: 'card payment', isVoided: false });
    expect(mapped.amount).toEqual({ minor: 1_824_000n, currency: 'INR' });
  });

  it('refuses a source we do not know', () => {
    expect(() => toTransfer({ ...row, source: 'rule' })).toThrow(MalformedRowError);
  });
});

describe('toLoanPayment', () => {
  const row = {
    id: 'p-1',
    household_id: 'h-1',
    liability_id: 'l-1',
    amount_minor: '3200000',
    currency: 'INR',
    paid_on: '2026-10-05',
    account_id: 'a-1',
    note: 'October instalment',
    voided_at: null,
  };

  it('maps a payment, the figure kept exact', () => {
    const mapped = toLoanPayment(row);
    expect(mapped).toMatchObject({ liabilityId: 'l-1', accountId: 'a-1', date: '2026-10-05', note: 'October instalment', isVoided: false });
    expect(mapped.amount).toEqual({ minor: 3_200_000n, currency: 'INR' });
  });

  it('reads no account as none, and a voided one as voided', () => {
    expect(toLoanPayment({ ...row, account_id: null }).accountId).toBeNull();
    expect(toLoanPayment({ ...row, voided_at: '2026-10-06T00:00:00Z' }).isVoided).toBe(true);
  });

  it('refuses a row with no loan or an amount that is not an integer', () => {
    expect(() => toLoanPayment({ ...row, liability_id: null })).toThrow(MalformedRowError);
    expect(() => toLoanPayment({ ...row, amount_minor: '32000.5' })).toThrow(MalformedRowError);
  });
});

describe('toIncomeRule', () => {
  const row = {
    id: 'r-1',
    household_id: 'h-1',
    name: 'Salary',
    direction: 'credit',
    credit_category: 'salary',
    member_id: 'm-1',
    account_id: 'a-1',
    amount_minor: '14200000',
    currency: 'INR',
    cadence: 'monthly',
    due_day: 1,
    next_due: '2026-11-01',
    visibility: 'personal',
    reminder_days: 2,
    status: 'active',
  };

  it('maps a credit rule, which never posts by itself', () => {
    const mapped = toIncomeRule(row);
    expect(mapped).toMatchObject({ id: 'r-1', name: 'Salary', category: 'salary', accountId: 'a-1', cadence: 'monthly', dueDay: 1, nextDue: '2026-11-01', reminderDays: 2, status: 'active' });
    expect(mapped.amount).toEqual({ minor: 14_200_000n, currency: 'INR' });
  });

  it('LI-I8 — refuses a debit rule: an expense rule is not an income rule', () => {
    expect(() => toIncomeRule({ ...row, direction: 'debit', credit_category: null, account_id: null })).toThrow(MalformedRowError);
  });

  it('reads a rule with no account as null: a household with no accounts still has a salary (LI-I4)', () => {
    expect(toIncomeRule({ ...row, account_id: null }).accountId).toBeNull();
  });
});

describe('toTaxInput', () => {
  const row = { id: 'i-1', household_id: 'h-1', member_id: 'm-1', tax_year: '2026-27', head: 'salary', amount_minor: '22800000', currency: 'INR', tds_minor: '3100000', source: 'payslip', created_by: 'u-1', updated_at: '2026-04-13T20:30:00Z' };

  it('maps a typed gross figure with its tax deducted, and who typed it', () => {
    const mapped = toTaxInput(row);
    expect(mapped).toMatchObject({ memberId: 'm-1', taxYear: '2026-27', head: 'salary', source: 'payslip', typedBy: 'u-1' });
    expect(mapped.amount).toEqual({ minor: 22_800_000n, currency: 'INR' });
    expect(mapped.tds).toEqual({ minor: 3_100_000n, currency: 'INR' });
  });

  it('reads the day a figure was last typed in India: 2 a.m. on the 14th there is still the 13th in UTC', () => {
    expect(toTaxInput(row).updatedOn).toBe('2026-04-14');
  });

  it('reads no tax deducted as none, and not as zero', () => {
    expect(toTaxInput({ ...row, tds_minor: null }).tds).toBeNull();
  });

  it('refuses a head the design does not list, and a source we do not know', () => {
    expect(() => toTaxInput({ ...row, head: 'house_property' })).toThrow(MalformedRowError);
    expect(() => toTaxInput({ ...row, source: 'guess' })).toThrow(MalformedRowError);
  });
});

describe('the sum functions’ rows', () => {
  it('LI-I13 — reads came in and refunds per currency, and nothing about a member', () => {
    const totals = toMoneyTotals({ currency: 'INR', came_in_minor: '28325000', refunds_minor: '129900' });
    expect(totals).toEqual({ cameIn: { minor: 28_325_000n, currency: 'INR' }, refunds: { minor: 129_900n, currency: 'INR' } });
    expect(Object.keys(totals)).not.toContain('memberId');
  });

  it('LI-I27 — reads the cash reserve per currency with how many accounts it counted, and nothing about an account or a member', () => {
    const reserve = toCashReserve({ currency: 'INR', reserve_minor: '21518000', accounts_counted: 3, accounts_total: 4 });
    expect(reserve).toEqual({ reserve: { minor: 21_518_000n, currency: 'INR' }, counted: 3, total: 4 });
    expect(Object.keys(reserve)).toEqual(['reserve', 'counted', 'total']);
  });

  it('reads the month close of what the caller cannot read as sums per currency, and nothing about an account or a member', () => {
    const row = {
      currency: 'INR',
      left_minor: '15944000',
      outside_minor: '0',
      refunds_minor: '0',
      came_in_minor: '14000000',
      into_holdings_minor: '800000',
      out_of_holdings_minor: '300000',
    };
    const close = toPrivateClose(row);
    expect(close).toEqual({
      currency: 'INR',
      left: 15_944_000n,
      outside: 0n,
      refunds: 0n,
      cameIn: 14_000_000n,
      intoHoldings: 800_000n,
      outOfHoldings: 300_000n,
    });
    expect(() => toPrivateClose({ ...row, left_minor: 'a lot' })).toThrow(MalformedRowError);
  });

  it('refuses a count that is not a whole number, rather than reading it as none', () => {
    expect(() => toCashReserve({ currency: 'INR', reserve_minor: '1', accounts_counted: 'three', accounts_total: 4 })).toThrow(MalformedRowError);
  });

  it('reads the household’s yearly salary and business income per currency', () => {
    expect(toYearlyIncomeTotals({ currency: 'INR', yearly_salary_minor: '530400000', yearly_business_minor: '273600000' })).toEqual({
      yearlySalary: { minor: 530_400_000n, currency: 'INR' },
      yearlyBusiness: { minor: 273_600_000n, currency: 'INR' },
    });
  });

  it('refuses a figure too large to have survived JSON rather than understating a household total', () => {
    expect(() => toMoneyTotals({ currency: 'INR', came_in_minor: 1e21, refunds_minor: '0' })).toThrow(MalformedRowError);
  });
});

describe('toCardPaymentDue', () => {
  const row = { id: 'd1', household_id: 'h1', account_id: 'a1', statement_on: '2026-11-17', due_on: '2026-12-05', amount_minor: '2864000', currency: 'INR' };

  it('reads the statement, the due day and the sum exactly, in the card’s currency', () => {
    expect(toCardPaymentDue(row)).toEqual({ id: 'd1', householdId: 'h1', accountId: 'a1', statementOn: '2026-11-17', dueOn: '2026-12-05', amount: { minor: 2_864_000n, currency: 'INR' } });
  });

  it('refuses a row that is not one rather than guessing: a date that is not a date, a sum that is not whole', () => {
    expect(() => toCardPaymentDue({ ...row, due_on: '5 Dec' })).toThrow();
    expect(() => toCardPaymentDue({ ...row, amount_minor: '28640.5' })).toThrow();
    expect(() => toCardPaymentDue({ ...row, currency: undefined })).toThrow();
  });
});
