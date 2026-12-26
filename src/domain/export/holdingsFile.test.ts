import { describe, expect, it } from 'vitest';

import { money } from '../../lib/money.ts';
import { buildHoldingsFile, holdingsFileName, type ExportHolding, type HoldingsInput } from './holdingsFile.ts';

// Invented data throughout.
const ME = 'member-me';
const NOW = new Date('2026-12-26T04:45:00Z'); // 10:15 in India

const inr = (minor: number) => money(BigInt(minor), 'INR');
const usd = (minor: number) => money(BigInt(minor), 'USD');

function holding(id: string, over: Partial<ExportHolding> = {}): ExportHolding {
  return {
    id,
    memberId: ME,
    isPrivate: false,
    isArchived: false,
    quantity: '0',
    stated: null,
    instrument: { kind: 'equity', goldForm: null, name: `Instrument ${id}`, symbol: id.toUpperCase(), isin: `INE000000${id.slice(-1)}01`, currency: 'INR' },
    ...over,
  };
}

const instrument = (over: Partial<ExportHolding['instrument']>): ExportHolding['instrument'] => ({ ...holding('h1').instrument, ...over });

const lot = (holdingId: string, id: string, acquiredOn: string, quantity: string, cost: number, kind = 'purchase', currency = 'INR') =>
  ({ id, holdingId, acquiredOn, quantity, cost: money(BigInt(cost), currency as 'INR'), kind }) as const;

const sale = (holdingId: string, id: string, disposedOn: string, quantity: string, proceeds: number) =>
  ({ id, holdingId, disposedOn, quantity, proceeds: inr(proceeds) }) as const;

function build(input: Partial<HoldingsInput>) {
  return buildHoldingsFile({ memberId: ME, now: NOW, holdings: [], lots: [], disposals: [], valuations: [], ...input });
}

const only = (input: Partial<HoldingsInput>) => build(input).file.holdings[0]!;

describe('IV-I1 — the file holds the signed-in member’s own holdings and no one else’s', () => {
  it('refuses the whole file when one holding is another member’s', () => {
    expect(() => build({ holdings: [holding('h1', { quantity: '1' }), holding('h2', { memberId: 'member-other' })] })).toThrow(/not yours/);
  });

  it('refuses a purchase, a sale or a value of a holding that is not in the list', () => {
    const holdings = [holding('h1', { quantity: '1' })];
    expect(() => build({ holdings, lots: [lot('h9', 'l1', '2026-01-01', '1', 100)] })).toThrow(/not yours/);
    expect(() => build({ holdings, disposals: [sale('h9', 's1', '2026-01-01', '1', 100)] })).toThrow(/not yours/);
    expect(() => build({ holdings, valuations: [{ holdingId: 'h9', date: '2026-01-01', amount: inr(1) }] })).toThrow(/not yours/);
  });

  it('includes the member’s own private holding and counts it', () => {
    const made = build({ holdings: [holding('h1', { quantity: '1', isPrivate: true }), holding('h2', { quantity: '1' })] });
    expect(made.file.holdings).toHaveLength(2);
    expect(made.preview.privateCount).toBe(1);
  });
});

describe('IV-I2 — the file names nobody and no account', () => {
  it('carries no name, account, folio, PAN, broker or note that came in with the rows', () => {
    const noisy = {
      ...holding('h1', { quantity: '1', isPrivate: true }),
      member: { displayName: 'Asha Verma' },
      householdName: 'Verma household',
      costAccountName: 'HDFC savings 4321',
      folio: 'FOLIO-998877',
      pan: 'ABCDE1234F',
      broker: 'Zerodha',
    } as ExportHolding;
    const noted = { ...lot('h1', 'l1', '2026-01-01', '1', 100), note: 'bought for Asha', paidVia: { accountId: 'acc-77' } };
    const text = build({ holdings: [noisy, holding('h2', { instrument: instrument({ kind: 'deposit', name: 'FD Asha' }) })], lots: [noted] }).text;
    for (const secret of ['Asha', 'Verma', 'HDFC', '4321', 'FOLIO', 'ABCDE1234F', 'Zerodha', 'bought for', 'acc-77', ME]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe('IV-I3 — lots are the units still held, first in first out, and figures are exact', () => {
  it('takes a sale across two lots, leaving what is left of the second', () => {
    const got = only({
      holdings: [holding('h1', { quantity: '5' })],
      lots: [lot('h1', 'l1', '2025-01-10', '10', 100_000), lot('h1', 'l2', '2025-02-10', '10', 120_000)],
      disposals: [sale('h1', 's1', '2025-03-10', '15', 200_000)],
    });
    expect(got.lots).toEqual([{ date: '2025-02-10', quantity: '5', cost_minor: 60_000 }]);
    expect(got.quantity).toBe('5');
    expect(got.purchases_complete).toBe(true);
  });

  it('writes fractional instalments as decimal text and a US holding in cents', () => {
    const got = build({
      holdings: [holding('h1', { instrument: instrument({ kind: 'etf', symbol: 'VOO', isin: null, currency: 'USD', name: 'Vanguard S&P 500 ETF' }) })],
      lots: [
        { ...lot('h1', 'l1', '2026-11-03', '0.07214355', 0), cost: usd(4000) },
        { ...lot('h1', 'l2', '2026-11-10', '0.07198112', 0), cost: usd(4000) },
      ],
      valuations: [
        { holdingId: 'h1', date: '2026-12-20', amount: usd(7900) },
        { holdingId: 'h1', date: '2026-12-24', amount: usd(8000) },
      ],
    });
    expect(got.file.holdings[0]).toEqual({
      ref: 'h1',
      kind: 'etf',
      market: 'US',
      isin: null,
      amfi_code: null,
      ticker: 'VOO',
      exchange: null,
      name: 'Vanguard S&P 500 ETF',
      currency: 'USD',
      quantity: '0.14412467',
      latest_value: { amount_minor: 8000, date: '2026-12-24' },
      purchases_complete: true,
      incomplete_reason: null,
      lots: [
        { date: '2026-11-03', quantity: '0.07214355', cost_minor: 4000 },
        { date: '2026-11-10', quantity: '0.07198112', cost_minor: 4000 },
      ],
    });
    expect(got.preview.usCount).toBe(1);
    expect(got.preview.noIsin).toEqual(['Vanguard S&P 500 ETF']);
  });

  it('heads the file with its format, version and the time in India, and names it by that date', () => {
    const made = build({});
    expect(made.file).toMatchObject({ format: 'famfinast-holdings', version: 1, exported_at: '2026-12-26T10:15:00+05:30' });
    expect(JSON.parse(made.text)).toEqual(made.file);
    expect(holdingsFileName(new Date('2026-12-25T20:00:00Z'))).toBe('famfinast-holdings-2026-12-26.json');
  });

  it('writes no value where none is recorded', () => {
    expect(only({ holdings: [holding('h1', { quantity: '2' })] }).latest_value).toBeNull();
  });
});

describe('IV-I4 — purchases_complete is false, with its reason, when the purchases do not account for the holding', () => {
  const stated = (quantity: string) => ({ quantity, asOf: '2025-11-30' });

  it('says so when the purchases fall short of the statement, and keeps the statement’s count', () => {
    const got = only({ holdings: [holding('h1', { stated: stated('342.118') })], lots: [lot('h1', 'l1', '2025-01-01', '210.5', 100)] });
    expect(got.purchases_complete).toBe(false);
    expect(got.incomplete_reason).toBe('Your purchases come to 210.5 units; the statement of 30 Nov 2025 says 342.118.');
    expect(got.quantity).toBe('342.118');
    expect(got.lots).toEqual([{ date: '2025-01-01', quantity: '210.5', cost_minor: 100 }]);
  });

  it('says so when the purchases add up to more than the statement', () => {
    const got = only({ holdings: [holding('h1', { stated: stated('1') })], lots: [lot('h1', 'l1', '2025-01-01', '2', 100)] });
    expect(got.purchases_complete).toBe(false);
  });

  it('says so when a sale has no purchase', () => {
    const got = only({
      holdings: [holding('h1', { stated: stated('3') })],
      lots: [lot('h1', 'l1', '2025-10-01', '3', 100)],
      disposals: [sale('h1', 's1', '2025-08-12', '5', 900)],
    });
    expect(got.incomplete_reason).toContain('A sale of 5 on 12 Aug 2025 has no purchase.');
  });

  it('says so when there are no purchases at all', () => {
    const got = only({ holdings: [holding('h1', { quantity: '4' })] });
    expect(got).toMatchObject({ purchases_complete: false, incomplete_reason: 'No purchases are recorded.', lots: [], quantity: '4' });
  });

  it('writes null, never 0, for a gift with no cost, and counts a bonus at nil as complete', () => {
    const gift = only({ holdings: [holding('h1')], lots: [lot('h1', 'l1', '2025-01-01', '2', 0, 'gift')] });
    expect(gift.lots).toEqual([{ date: '2025-01-01', quantity: '2', cost_minor: null }]);
    expect(gift.purchases_complete).toBe(false);
    expect(gift.incomplete_reason).toBe('A gift, transfer or ESOP has no cost recorded.');

    const bonus = only({ holdings: [holding('h1')], lots: [lot('h1', 'l1', '2025-01-01', '2', 100), lot('h1', 'l2', '2025-02-01', '2', 0, 'bonus')] });
    expect(bonus.lots[1]).toEqual({ date: '2025-02-01', quantity: '2', cost_minor: 0 });
    expect(bonus.purchases_complete).toBe(true);
  });

  it('counts purchases with no statement as complete and lists them as not checked', () => {
    const made = build({ holdings: [holding('h1')], lots: [lot('h1', 'l1', '2025-01-01', '2', 100)] });
    expect(made.file.holdings[0]!.purchases_complete).toBe(true);
    expect(made.preview.unchecked).toBe(1);
    expect(made.preview.incomplete).toEqual([]);
  });

  it('lists each incomplete holding in the preview with its reason', () => {
    const made = build({ holdings: [holding('h1', { quantity: '4' })] });
    expect(made.preview.incomplete).toEqual([{ name: 'Instrument h1', reason: 'No purchases are recorded.' }]);
  });
});

describe('IV-I5 — only active holdings with units held are listed, by kind', () => {
  const of = (id: string, over: Partial<ExportHolding['instrument']>) => holding(id, { quantity: '1', instrument: instrument({ name: id, ...over }) });

  it('maps each kind, a gold ETF beside physical gold included, and leaves the rest out without a name', () => {
    const made = build({
      holdings: [
        of('a', { kind: 'equity' }),
        of('b', { kind: 'etf' }),
        of('c', { kind: 'mutual_fund' }),
        of('d', { kind: 'gold', goldForm: 'etf' }),
        of('e', { kind: 'gold', goldForm: 'fund' }),
        of('f', { kind: 'gold', goldForm: 'physical' }),
        of('g', { kind: 'deposit' }),
        of('h', { kind: 'bond' }),
        of('i', { kind: 'retirement' }),
        of('j', { kind: 'other' }),
        of('k', { kind: 'equity', currency: 'GBP' }),
      ],
    });
    expect(made.file.holdings.map((h) => [h.ref, h.kind])).toEqual([
      ['a', 'stock'],
      ['b', 'etf'],
      ['c', 'mutual_fund'],
      ['d', 'etf'],
      ['e', 'mutual_fund'],
    ]);
    expect(made.file.left_out).toEqual([
      { kind: 'gold', reason: 'Not a market investment' },
      { kind: 'deposit', reason: 'Not a market investment' },
      { kind: 'bond', reason: 'Not a market investment' },
      { kind: 'retirement', reason: 'Not a market investment' },
      { kind: 'other', reason: 'Not a market investment' },
      { kind: 'equity', reason: 'Not an Indian or US market holding' },
    ]);
    expect(made.preview).toMatchObject({ total: 5, stock: 1, mutualFund: 2, etf: 2, goldFunds: 1 });
  });

  it('does not list sold gold or a repaid bond as left out', () => {
    const made = build({
      holdings: [holding('h1', { instrument: instrument({ kind: 'gold', goldForm: 'physical' }) }), holding('h2', { instrument: instrument({ kind: 'bond' }) })],
      lots: [lot('h1', 'l1', '2025-01-01', '10', 100), lot('h2', 'l2', '2025-01-01', '1', 100)],
      disposals: [sale('h1', 's1', '2025-02-01', '10', 100), sale('h2', 's2', '2025-02-01', '1', 100)],
    });
    expect(made.file.left_out).toEqual([]);
  });

  it('leaves out an archived holding and one sold down to nothing, without listing them anywhere', () => {
    const made = build({
      holdings: [holding('h1', { quantity: '1', isArchived: true }), holding('h2')],
      lots: [lot('h2', 'l1', '2025-01-01', '1', 100)],
      disposals: [sale('h2', 's1', '2025-02-01', '1', 100)],
    });
    expect(made.file.holdings).toEqual([]);
    expect(made.file.left_out).toEqual([]);
  });
});
