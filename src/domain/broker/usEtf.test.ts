import { describe, expect, it } from 'vitest';
import type { Cell } from '../export/cells.ts';
import type { ReadSheet } from '../export/workbook.ts';
import { parseQuantity } from '../../lib/quantity.ts';
import type { BrokerTrade } from './common.ts';
import { parseIndmoneyHoldings, parseIndmoneyTrades } from './indmoney.ts';
import { instrumentKey, planTrades, type ExistingPosition } from './plan.ts';
import { parseZerodhaHoldings } from './zerodha.ts';

/** US ETFs from INDmoney (docs/design/investments.md, part C). Every name and figure is invented. */

const trade = (over: Partial<BrokerTrade> = {}): BrokerTrade => ({
  source: 'indmoney',
  date: '2026-11-03',
  symbol: 'ZZZ',
  side: 'buy',
  currency: 'USD',
  quantity: '0.07',
  price: '500',
  amountMinor: 3_500n,
  commissionMinor: 0n,
  ...over,
});

const none: ReadonlyMap<string, ExistingPosition> = new Map();
/** What the records hold after a plan is written: its lots, on top of any already there. */
const written = (plan: ReturnType<typeof planTrades>, before: ExistingPosition = { lots: [], disposals: [] }): ReadonlyMap<string, ExistingPosition> =>
  new Map([
    [
      'USD ZZZ',
      {
        lots: [...before.lots, ...(plan.positions[0]?.lots ?? []).map((lot, at) => ({ id: `l${String(before.lots.length + at)}`, acquiredOn: lot.acquiredOn, quantity: parseQuantity(lot.quantity), costMinor: lot.costMinor }))],
        disposals: [...before.disposals, ...(plan.positions[0]?.disposals ?? []).map((sale, at) => ({ id: `d${String(at)}`, disposedOn: sale.disposedOn, quantity: parseQuantity(sale.quantity), proceedsMinor: sale.proceedsMinor }))],
      },
    ],
  ]);

const lotsOf = (plan: ReturnType<typeof planTrades>) => plan.positions[0]?.lots ?? [];

describe('one lot for each INDmoney purchase', () => {
  it('IV-I9 — keeps a weekly fractional SIP as one lot a week', () => {
    const plan = planTrades({ trades: ['2026-11-03', '2026-11-10', '2026-11-17'].map((date) => trade({ date: date as BrokerTrade['date'] })), existing: none });
    expect(lotsOf(plan).map((lot) => [lot.acquiredOn, lot.quantity])).toEqual([
      ['2026-11-03', '0.07'],
      ['2026-11-10', '0.07'],
      ['2026-11-17', '0.07'],
    ]);
  });

  it('IV-I9 — keeps two purchases alike on one day as two lots, each with its own key, the first key as it always was', () => {
    const lots = lotsOf(planTrades({ trades: [trade(), trade()], existing: none }));
    expect(lots).toHaveLength(2);
    expect(lots[0]?.key).toBe('broker|indmoney|ZZZ|lot|2026-11-03|7000000|3500');
    expect(lots[1]?.key).toBe('broker|indmoney|ZZZ|lot|2026-11-03|7000000|3500|2');
  });

  it('IV-I9 — adds nothing when the same file is read again', () => {
    const trades = [trade(), trade(), trade({ date: '2026-11-10' })];
    const again = planTrades({ trades, existing: written(planTrades({ trades, existing: none })) });
    expect(lotsOf(again)).toEqual([]);
    expect(again.positions[0]?.alreadyRecorded.lots).toBe(3);
  });

  it('IV-I9 — adds only what an overlapping file has and the records do not, including a second twin', () => {
    const first = written(planTrades({ trades: [trade()], existing: none }));
    const plan = planTrades({ trades: [trade(), trade(), trade({ date: '2026-11-10' })], existing: first });
    expect(lotsOf(plan).map((lot) => lot.key)).toEqual(['broker|indmoney|ZZZ|lot|2026-11-03|7000000|3500|2', 'broker|indmoney|ZZZ|lot|2026-11-10|7000000|3500']);
  });

  const tenth: ReadonlyMap<string, ExistingPosition> = new Map([['USD ZZZ', { lots: [{ id: 'a', acquiredOn: '2026-11-03', quantity: parseQuantity('0.1'), costMinor: 5_000n }], disposals: [] }]]);
  const small = trade({ quantity: '0.06', amountMinor: 3_000n });
  const large = trade({ quantity: '0.1', amountMinor: 5_000n });

  it.each([
    ['the small one first', [small, large]],
    ['the large one first', [large, small]],
  ])('IV-I9 — writes a second, smaller purchase of the same day and price, with %s in the file', (_, trades) => {
    expect(lotsOf(planTrades({ trades, existing: tenth })).map((lot) => lot.quantity)).toEqual(['0.06']);
  });

  it('IV-I9 — writes a smaller purchase that does not account for the whole of a recorded lot', () => {
    expect(lotsOf(planTrades({ trades: [small], existing: tenth })).map((lot) => lot.quantity)).toEqual(['0.06']);
  });

  it('IV-I9 — adds nothing where purchases of one day and price make up a recorded lot exactly, as an earlier import merged them', () => {
    const plan = planTrades({ trades: [trade({ quantity: '0.04', amountMinor: 2_000n }), small, trade({ quantity: '0.07', amountMinor: 3_500n })], existing: tenth });
    expect(lotsOf(plan).map((lot) => lot.quantity)).toEqual(['0.07']);
    expect(plan.positions[0]?.alreadyRecorded.lots).toBe(2);
  });

  it('IV-I9 — matches a recorded lot of the same size before taking units from a larger one', () => {
    const existing: ReadonlyMap<string, ExistingPosition> = new Map([
      ['USD ZZZ', { lots: [{ id: 'a', acquiredOn: '2026-11-03', quantity: parseQuantity('0.1'), costMinor: 5_000n }, { id: 'b', acquiredOn: '2026-11-03', quantity: parseQuantity('0.06'), costMinor: 3_000n }], disposals: [] }],
    ]);
    const plan = planTrades({ trades: [trade({ quantity: '0.06', amountMinor: 3_000n }), trade({ quantity: '0.1', amountMinor: 5_000n })], existing });
    expect(lotsOf(plan)).toEqual([]);
  });

  it('IV-I9 — gives two sales alike on one day their own keys', () => {
    const sale = trade({ side: 'sell', date: '2026-11-20', quantity: '0.01', amountMinor: 500n });
    const keys = planTrades({ trades: [trade(), sale, sale], existing: none }).positions[0]?.disposals.map((each) => each.key);
    expect(new Set(keys).size).toBe(2);
  });
});

describe('a ticker within its currency', () => {
  it('IV-I13 — never gives a US ticker the key of an Indian one of the same symbol', () => {
    expect(instrumentKey({ isin: null, symbol: 'ZZZ', currency: 'USD' })).not.toBe(instrumentKey({ isin: null, symbol: 'ZZZ', currency: 'INR' }));
    expect(instrumentKey({ isin: 'INE000A01010', symbol: 'ZZZ', currency: 'INR' })).toBe('INE000A01010');
  });
});

const holdingsSheets = (quantity: number | string, price: number, invested: number): ReadSheet[] => [
  { name: 'Holdings Report', rows: [['As Of Date', '2026-11-19'], [], ['Symbol', 'Name', 'Quantity', '($) Cost Price', '($) Invested Value'], ['ZZZ', 'Sample Index ETF', quantity, price, invested]] },
];
const TRADE_HEAD: Cell[] = ['Trade Date', 'Ticker', 'Side', 'Quantity', '($) Price', '($) Amount', '($) Commission', 'Status'];

describe('a ninth decimal', () => {
  it('IV-I12 — rounds a stated count to eight places, half up, and keeps what the file said', () => {
    const [row] = parseIndmoneyHoldings(holdingsSheets('0.290149585', 100, 29.01)).rows;
    expect(row).toMatchObject({ quantity: '0.29014959', fileQuantity: '0.290149585' });
    expect(parseQuantity(row?.quantity ?? '')).toBe(29_014_959n);
  });

  it('IV-I12 — says nothing was rounded where eight places were enough', () => {
    expect(parseIndmoneyHoldings(holdingsSheets('0.29014958', 100, 29.01)).rows[0]?.fileQuantity).toBeUndefined();
  });

  it('IV-I12 — refuses a purchase with more than eight places, naming its row', () => {
    const parsed = parseIndmoneyTrades([{ name: 'Trades Report', rows: [TRADE_HEAD, ['2026-11-03', 'ZZZ', 'BUY', '0.290149585', 100, 29.01, 0, 'FILLED']] }]);
    expect(parsed.rows).toEqual([]);
    expect(parsed.problems[0]).toMatch(/^row 2: the ZZZ trade on 2026-11-03 has a quantity with more than 8 decimal places/);
  });
});

describe('an ETF a Zerodha holdings file names', () => {
  const sheets = (sector: string): ReadSheet[] => [
    { name: 'Equity', rows: [['Equity Holdings Statement as on 2026-11-19'], ['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Average Price'], ['SAMPLEBEES', 'INF000A01010', sector, 10, 100]] },
  ];
  it('IV-I10 — is marked as one from its Sector column, and a share is not', () => {
    expect(parseZerodhaHoldings(sheets('ETF')).rows[0]?.etf).toBe(true);
    expect(parseZerodhaHoldings(sheets('IT')).rows[0]?.etf).toBeUndefined();
  });
});
