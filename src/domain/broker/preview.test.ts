import { describe, expect, it } from 'vitest';
import type { ReadSheet } from '../export/workbook.ts';
import { recogniseWorkbook } from './detect.ts';
import type { PlanNote, PlannedPosition, PositionsPlan, Refusal, StatedPosition } from './plan.ts';
import {
  averagePriceSentence,
  averagePriceWords,
  classifyStated,
  confirmSentences,
  countFiles,
  coverageNote,
  stockHeading,
  stockRows,
  fileRefusalSentence,
  fileSummary,
  noteSentence,
  previewStated,
  refusalSentence,
  statedWords,
  type StatedOutcome,
  TAX_SUMMARY_SENTENCE,
  writesStated,
  type Counts,
  type StatedOnRecord,
} from './preview.ts';

/** What the broker import's preview says (docs/decisions.md, "Broker files" and "The broker import boards", 28 November 2026). Wording follows the moment: a preview says what will happen, a result what did. */

const stated = (over: Partial<StatedPosition> = {}): StatedPosition => ({
  source: 'zerodha',
  symbol: 'INFY',
  isin: 'INE009A01021',
  name: 'Infosys',
  instrument: 'equity',
  currency: 'INR',
  quantity: '40',
  asOf: '2026-11-19',
  averagePrice: '1520.5',
  ...over,
});

const record = (quantity: string, asOf: StatedOnRecord['asOf']): StatedOnRecord => ({ quantity, asOf });

const sheet = (name: string, rows: ReadSheet['rows'] = []): ReadSheet => ({ name, rows });

describe('recogniseWorkbook — which file this is, and which a person should not bring', () => {
  it('knows a Zerodha holdings statement and a tradewise file by what the reader already knows', () => {
    const holdings = [sheet('Equity', [['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Average Price']])];
    expect(recogniseWorkbook(holdings)).toEqual({ kind: 'zerodha_holdings' });
    expect(recogniseWorkbook([sheet('Tradewise Exits from 2026-04-01')])).toEqual({ kind: 'zerodha_exits' });
  });

  it('reads Zerodha’s tax P&L workbook for the sheet that is the tradewise file, since that sheet is what an import is', () => {
    const workbook = [sheet('Tradewise Exits from 2026-04-01'), sheet('Equity and Non Equity'), sheet('Open Positions as of 2026-11-19'), sheet('Ledger Balances')];
    expect(recogniseWorkbook(workbook)).toEqual({ kind: 'zerodha_exits' });
  });

  it('refuses a Zerodha profit-and-loss summary that has no tradewise sheet', () => {
    expect(recogniseWorkbook([sheet('Equity', [['Symbol', 'ISIN', 'Quantity', 'Buy Value', 'Sell Value', 'Realized P&L']]), sheet('Other Debits and Credits')])).toEqual({ kind: 'tax_workbook' });
    expect(recogniseWorkbook([sheet('Equity and Non Equity'), sheet('F&O')])).toEqual({ kind: 'tax_workbook' });
  });

  it('refuses INDmoney’s US-stock tax workbook, by its Schedule FA and Form 67 sheets', () => {
    expect(recogniseWorkbook([sheet('US Stocks'), sheet('Schedule FSI'), sheet('Schedule TR'), sheet('Schedule FA'), sheet('Form 67')])).toEqual({ kind: 'tax_workbook' });
  });

  it('does not take INDmoney’s trades for a tax workbook', () => {
    const trades = [sheet('Trades Report', [['Trade Date', 'Ticker', 'Side', 'Quantity']])];
    expect(recogniseWorkbook(trades)).toEqual({ kind: 'indmoney_trades' });
  });

  it('says nothing is known about any other workbook', () => {
    expect(recogniseWorkbook([sheet('Sheet1', [['Date', 'Narration', 'Debit', 'Credit']])])).toEqual({ kind: 'unknown' });
    expect(recogniseWorkbook([])).toEqual({ kind: 'unknown' });
  });
});

describe('what is said of a file that is left out', () => {
  it('says the owner’s sentence for a tax summary, whole', () => {
    expect(TAX_SUMMARY_SENTENCE).toBe('This is a tax summary. The app works out tax from your trades, so import the tradewise or trades file instead.');
    expect(fileRefusalSentence({ kind: 'tax_workbook' })).toBe(TAX_SUMMARY_SENTENCE);
  });

  it('says a file is not one it can read, with why', () => {
    expect(fileRefusalSentence({ kind: 'unknown' })).toMatch(/^This is not a file I can read: it has none of the columns a Zerodha or INDmoney file has\./);
    expect(fileRefusalSentence({ kind: 'unreadable', why: 'row 12: SAMPLE1 has a date I cannot read.' })).toBe('This is not a file I can read: row 12: SAMPLE1 has a date I cannot read.');
  });
});

describe('classifyStated — a quantity a holdings statement states, against what the holding already states', () => {
  it('is new where nothing is stated', () => {
    expect(classifyStated(stated(), null)).toBe('new');
  });

  it('replaces an earlier statement', () => {
    expect(classifyStated(stated(), record('20', '2026-09-30'))).toBe('replaces');
  });

  it('is already in where the same figure for the same day is stated, whatever the zeros', () => {
    expect(classifyStated(stated({ quantity: '120' }), record('120.000', '2026-11-19'))).toBe('already_in');
    expect(classifyStated(stated({ quantity: '0.4375' }), record('0.43750000', '2026-11-19'))).toBe('already_in');
  });

  it('is older, not written, where a later figure is already stated', () => {
    expect(classifyStated(stated({ quantity: '812.5' }), record('900', '2026-11-22'))).toBe('older');
  });

  it('keeps the first figure for a day: a second, different one for the same day is not written either, and says so', () => {
    expect(classifyStated(stated({ quantity: '41' }), record('40', '2026-11-19'))).toBe('differs');
  });

  it('writes only what is new or replaces', () => {
    expect(['new', 'replaces', 'already_in', 'older', 'differs'].map((outcome) => writesStated(outcome as never))).toEqual([true, true, false, false, false]);
  });
});

describe('previewStated — each stated quantity with its outcome, and the figure it meets', () => {
  it('reads the figure on record by the position’s key: its ISIN, else its symbol', () => {
    const held = new Map([
      ['INE009A01021', { lots: [], disposals: [], name: 'Infosys Ltd', stated: record('20', '2026-09-30') }],
      ['USD AAPL', { lots: [], disposals: [], name: null, stated: record('2', '2026-11-19') }],
    ]);
    const lines = previewStated([stated(), stated({ symbol: 'AAPL', isin: null, source: 'indmoney', currency: 'USD', quantity: '2' }), stated({ symbol: 'TCS', isin: 'INE467B01029' })], held);
    expect(lines.map((line) => [line.stated.symbol, line.outcome])).toEqual([
      ['INFY', 'replaces'],
      ['AAPL', 'already_in'],
      ['TCS', 'new'],
    ]);
    expect(lines[0]?.onRecord).toEqual(record('20', '2026-09-30'));
  });

  it('reads how much of the stated quantity the purchases on record cover, from lots less sales', () => {
    const lot = (quantity: bigint) => ({ id: 'l', acquiredOn: '2024-01-05' as const, quantity, costMinor: 1n });
    const sale = (quantity: bigint) => ({ id: 'd', disposedOn: '2025-01-05' as const, quantity, proceedsMinor: 1n });
    const held = new Map([['INE009A01021', { lots: [lot(800_000_000n), lot(200_000_000n)], disposals: [sale(300_000_000n)], name: null, stated: null }]]);
    expect(previewStated([stated({ quantity: '10' })], held)[0]?.coveredQuantity).toBe('7');
  });
});

describe('what a stated line says', () => {
  const line = (over: Partial<StatedPosition>, on: StatedOnRecord | null) => previewStated([stated(over)], new Map(on === null ? [] : [[over.isin === null ? (over.symbol ?? 'INFY') : (over.isin ?? 'INE009A01021'), { lots: [], disposals: [], name: null, stated: on }]]))[0]!;

  it('says a new quantity as held on its day', () => {
    expect(statedWords(line({}, null))).toEqual(['States 40 shares held on 19 Nov 2026.']);
    expect(statedWords(line({ instrument: 'mutual_fund', quantity: '1204.317' }, null))).toEqual(['States 1,204.317 units held on 19 Nov 2026.']);
    expect(statedWords(line({ instrument: 'us_stock', quantity: '0.4375' }, null))).toEqual(['States 0.4375 shares held on 19 Nov 2026.']);
  });

  it('says what a statement replaces', () => {
    expect(statedWords(line({ quantity: '25' }, record('20', '2026-10-30')))).toEqual(['States 25 shares held on 19 Nov 2026.', 'Replaces the 20 stated on 30 Oct, an earlier statement.']);
  });

  it('says a figure is already in, and not written again', () => {
    expect(statedWords(line({ quantity: '120', instrument: 'mutual_fund' }, record('120', '2026-11-19')))).toEqual(['120 units on 19 Nov is already stated. Not written again.']);
  });

  it('says a figure is older than the one held, and so not written', () => {
    expect(statedWords(line({ quantity: '812.5', instrument: 'mutual_fund' }, record('900', '2026-11-22')))).toEqual([
      'You already have 900 units stated on 22 Nov, which is later. This 19 Nov figure is older, so it is not written.',
    ]);
  });

  it('says a day’s first figure is kept', () => {
    expect(statedWords(line({ quantity: '41' }, record('40', '2026-11-19')))).toEqual([
      'You already have 40 shares stated on 19 Nov. A second figure for the same day is not written, so that one stands.',
    ]);
  });
});

describe('a figure superseded inside the import says so, and says where the later one is', () => {
  const within = (outcome: StatedOutcome, over: Partial<StatedPosition>, kept: StatedOnRecord) => ({ stated: stated(over), outcome, onRecord: kept, coveredQuantity: null, within: true });

  it('says an earlier day’s figure is older than one in another file of the import', () => {
    expect(statedWords(within('older', { quantity: '35' }, record('40', '2026-11-25')))).toEqual([
      'Another file chosen with this one states 40 shares on 25 Nov, which is later. This 19 Nov figure is older, so it is not written.',
    ]);
  });

  it('says a second, different figure for the same day in another file is not written, and the first stands', () => {
    expect(statedWords(within('differs', { quantity: '41' }, record('40', '2026-11-19')))).toEqual([
      'Another file chosen with this one states 40 shares for 19 Nov. A second figure for the same day is not written, so that one stands.',
    ]);
  });

  it('says the same figure in another file is already in', () => {
    expect(statedWords(within('already_in', { quantity: '40' }, record('40', '2026-11-19')))).toEqual(['The same figure is in another file chosen with this one. Not written again.']);
  });
});

describe('the broker’s average price, in words and never as cost', () => {
  it('says whose it is, its day, and that it is the broker’s own', () => {
    expect(averagePriceWords(stated())).toBe('Zerodha’s average price ₹1,520.50 on 19 Nov, as the broker states it.');
    expect(averagePriceWords(stated({ source: 'indmoney', currency: 'USD', averagePrice: '461.2' }))).toBe('INDmoney’s average price $461.20 on 19 Nov, as the broker states it.');
  });

  it('keeps the places the broker gave, beyond two', () => {
    expect(averagePriceWords(stated({ source: 'indmoney', currency: 'USD', averagePrice: '132.5143' }))).toBe('INDmoney’s average price $132.5143 on 19 Nov, as the broker states it.');
  });

  it('says it for a holding that does not know which broker stated it, as the broker’s, and never as cost', () => {
    expect(averagePriceSentence({ price: '1520.5', currency: 'INR', asOf: '2026-11-19', broker: null })).toBe('The broker’s average price ₹1,520.50 on 19 Nov, as the broker states it.');
    expect(averagePriceSentence({ price: '132.5143', currency: 'USD', asOf: '2026-11-19', broker: 'indmoney' })).toBe('INDmoney’s average price $132.5143 on 19 Nov, as the broker states it.');
  });

  it('drops the zeros the database pads a price with, keeping two places at least', () => {
    expect(averagePriceSentence({ price: '1520.500000', currency: 'INR', asOf: '2026-11-19', broker: null })).toBe('The broker’s average price ₹1,520.50 on 19 Nov, as the broker states it.');
    expect(averagePriceSentence({ price: '132.514300', currency: 'USD', asOf: '2026-11-19', broker: null })).toBe('The broker’s average price $132.5143 on 19 Nov, as the broker states it.');
    expect(averagePriceSentence({ price: '100.000000', currency: 'INR', asOf: '2026-11-19', broker: null })).toBe('The broker’s average price ₹100.00 on 19 Nov, as the broker states it.');
  });

  it('writes a currency it has no symbol for by its code', () => {
    expect(averagePriceSentence({ price: '10', currency: 'EUR', asOf: '2026-11-19', broker: null })).toBe('The broker’s average price EUR 10.00 on 19 Nov, as the broker states it.');
  });

  it('says nothing where the file gives no price', () => {
    expect(averagePriceWords(stated({ averagePrice: null }))).toBeNull();
  });

  it('groups lakhs as the household reads them', () => {
    expect(averagePriceWords(stated({ averagePrice: '123456.5' }))).toBe('Zerodha’s average price ₹1,23,456.50 on 19 Nov, as the broker states it.');
  });
});

describe('coverageNote — what the purchases on record cover of a stated quantity', () => {
  const covered = (quantity: string, coveredQuantity: string | null) => ({ stated: stated({ quantity }), outcome: 'new' as const, onRecord: null, coveredQuantity });

  it('says so when purchases cover part of it', () => {
    expect(coverageNote(covered('10', '6'))).toBe('Purchases on record cover 6 of the 10. Its cost and return read for those 6 until the rest are added.');
  });

  it('says nothing where they cover it, more than it, or none of it', () => {
    expect(coverageNote(covered('10', '10'))).toBeNull();
    expect(coverageNote(covered('10', '12'))).toBeNull();
    expect(coverageNote(covered('10', '0'))).toBeNull();
    expect(coverageNote(covered('10', null))).toBeNull();
  });

  it('says nothing about a figure that is not written', () => {
    expect(coverageNote({ stated: stated({ quantity: '10' }), outcome: 'older', onRecord: record('11', '2026-11-22'), coveredQuantity: '6' })).toBeNull();
  });
});

describe('a refusal and a note follow the moment', () => {
  const pairing: Refusal = { kind: 'pairing', symbol: 'INFY', broker: 'Zerodha', quantity: '10', soldOn: '2025-03-10', entryDate: '2024-01-05', fifoDate: '2023-06-01' };

  it('says what will not be written in a preview and what was not in a result', () => {
    expect(refusalSentence(pairing, 'will')).toBe(
      'INFY: Zerodha says the 10 sold on 10 Mar 2025 came from the purchase of 5 Jan 2024, but first in, first out against what you already hold takes it from 1 Jun 2023. Nothing for INFY will be written.',
    );
    expect(refusalSentence(pairing, 'did')).toBe(
      'INFY: Zerodha says the 10 sold on 10 Mar 2025 came from the purchase of 5 Jan 2024, but first in, first out against what you already hold takes it from 1 Jun 2023. Nothing for INFY was written.',
    );
  });

  it('says a holding with no date is not used', () => {
    expect(refusalSentence({ kind: 'no_date', symbol: 'INFY' }, 'will')).toMatch(/^INFY: .* so it will not be used\.$/);
    expect(refusalSentence({ kind: 'no_date', symbol: 'INFY' }, 'did')).toMatch(/^INFY: .* so it was not used\.$/);
  });

  it('says a sale with no purchase on record, the same in both', () => {
    const note: PlanNote = { kind: 'no_purchase', symbol: 'AAPL', quantity: '1', soldOn: '2025-02-03' };
    const expected = 'AAPL: 1 sold on 3 Feb 2025 has no purchase on record to come from, so its gain cannot be worked out until the purchase is added.';
    expect(noteSentence(note, 'will')).toBe(expected);
    expect(noteSentence(note, 'did')).toBe(expected);
  });

  it('says a purchase before 1 February 2018 has its sale’s tax left out', () => {
    const note: PlanNote = { kind: 'before_2018', symbol: 'SBIN', boughtOn: '2017-11-15' };
    expect(noteSentence(note, 'will')).toBe('bought before 1 Feb 2018. The tax rule for shares bought before then is not worked out yet, so this sale’s tax is left out until it is.');
    expect(noteSentence(note, 'did')).toBe('SBIN, bought before 1 Feb 2018: its sale’s tax is left out until that rule is worked out.');
  });
});

const counts = (over: Partial<Counts> = {}): Counts => ({
  purchases: 0,
  sales: 0,
  stated: 0,
  statedInFile: 0,
  alreadyIn: 0,
  older: 0,
  refused: 0,
  checked: [],
  ...over,
});

describe('fileSummary — the sentence at the foot of a preview', () => {
  it('says what a holdings file states, and why some are not written', () => {
    expect(fileSummary(counts({ statedInFile: 4, stated: 2, alreadyIn: 1, older: 1 }), 1)).toBe('This file states 4 quantities. 1 is already in, and 1 is older than what you have, so neither is written.');
    expect(fileSummary(counts({ statedInFile: 3, stated: 3 }), 1)).toBe('This file states 3 quantities.');
    expect(fileSummary(counts({ statedInFile: 2, stated: 1, alreadyIn: 1 }), 1)).toBe('This file states 2 quantities. 1 is already in, so it is not written.');
  });

  it('says what a tradewise file writes, what it leaves, and what it refuses', () => {
    expect(fileSummary(counts({ purchases: 3, sales: 4, alreadyIn: 1, refused: 1 }), 1)).toBe('This file writes 3 purchases and 4 sales, and leaves 1 already in. 1 stock is refused.');
  });

  it('says it for several files together', () => {
    expect(fileSummary(counts({ purchases: 2, sales: 2, stated: 2, statedInFile: 3, alreadyIn: 1 }), 2)).toBe('These two files write 2 purchases and 2 sales, state 2 quantities, and leave 1 already in.');
  });

  it('says one of a thing in the singular', () => {
    expect(fileSummary(counts({ purchases: 1, sales: 1 }), 1)).toBe('This file writes 1 purchase and 1 sale.');
    expect(fileSummary(counts({ purchases: 2, refused: 2 }), 1)).toBe('This file writes 2 purchases. 2 stocks are refused.');
  });

  it('says plainly that nothing would be written', () => {
    expect(fileSummary(counts({ alreadyIn: 2 }), 1)).toBe('This file writes nothing: 2 are already in.');
    expect(fileSummary(counts({ refused: 1 }), 1)).toBe('This file writes nothing. 1 stock is refused.');
  });
});

describe('confirmSentences — the summary before Import', () => {
  it('says the whole import, the rows not written and why, the refusal, and what is to check', () => {
    const all = counts({ purchases: 5, sales: 6, stated: 6, statedInFile: 10, alreadyIn: 3, older: 1, refused: 1, checked: ['SBIN', 'AAPL'] });
    expect(confirmSentences(all)).toEqual([
      'This writes 5 purchases and 6 sales and states 6 quantities. 3 are already in and 1 is older than what you have, so those are not written. 1 stock is refused, and nothing is written for it.',
      '2 stocks are written with a note to check: SBIN and AAPL.',
    ]);
  });

  it('names one stock to check in the singular, and three with commas', () => {
    expect(confirmSentences(counts({ purchases: 1, checked: ['SBIN'] }))[1]).toBe('1 stock is written with a note to check: SBIN.');
    expect(confirmSentences(counts({ purchases: 1, checked: ['A', 'B', 'C'] }))[1]).toBe('3 stocks are written with a note to check: A, B and C.');
  });

  it('leaves out what does not apply', () => {
    expect(confirmSentences(counts({ stated: 2, statedInFile: 2 }))).toEqual(['This states 2 quantities.']);
    expect(confirmSentences(counts({ purchases: 1, sales: 1 }))).toEqual(['This writes 1 purchase and 1 sale.']);
    expect(confirmSentences(counts({ alreadyIn: 4 }))).toEqual(['This writes nothing: 4 are already in, so those are not written.']);
  });
});

describe('countFiles — what the files do, counted', () => {
  const position = (over: Partial<PlannedPosition> = {}): PlannedPosition => ({ source: 'zerodha', symbol: 'INFY', isin: null, currency: 'INR', lots: [], disposals: [], alreadyRecorded: { lots: 0, disposals: 0 }, alreadyLots: [], alreadySales: [], ...over });
  const lot = { acquiredOn: '2024-01-05' as const, quantity: '1', costMinor: 1n, commissionMinor: 0n, key: 'k', note: '' };
  const sale = { disposedOn: '2025-01-05' as const, quantity: '1', proceedsMinor: 1n, commissionMinor: 0n, matchedPurchase: null, key: 'k', note: '' };
  const plan = (over: Partial<PositionsPlan>): PositionsPlan => ({ positions: [], refusals: [], notes: [], ...over });
  const pairing: Refusal = { kind: 'pairing', symbol: 'X', broker: 'Zerodha', quantity: '1', soldOn: '2025-01-05', entryDate: '2024-01-05', fifoDate: '2023-01-05' };

  it('counts what is written, what is already in, what is older, what is refused and what is to check', () => {
    const lines = previewStated(
      [stated({ symbol: 'A', isin: 'A' }), stated({ symbol: 'B', isin: 'B', quantity: '5' }), stated({ symbol: 'C', isin: 'C' }), stated({ symbol: 'D', isin: 'D', quantity: '7' })],
      new Map([
        ['B', { lots: [], disposals: [], name: null, stated: record('5', '2026-11-19') }],
        ['C', { lots: [], disposals: [], name: null, stated: record('9', '2026-11-22') }],
        ['D', { lots: [], disposals: [], name: null, stated: record('8', '2026-11-19') }],
      ]),
    );
    const trades = plan({
      positions: [position({ lots: [lot, lot], disposals: [sale], alreadyRecorded: { lots: 1, disposals: 0 } }), position({ symbol: 'TCS', lots: [lot], alreadyRecorded: { lots: 0, disposals: 1 } })],
      refusals: [pairing],
      notes: [{ kind: 'no_purchase', symbol: 'INFY', quantity: '1', soldOn: '2025-01-05' }, { kind: 'before_2018', symbol: 'INFY', boughtOn: '2017-11-15' }, { kind: 'before_2018', symbol: 'SBIN', boughtOn: '2017-11-15' }],
    });
    expect(countFiles({ plans: [trades], lines, refusals: [{ kind: 'no_date', symbol: 'Z' }] })).toEqual({
      purchases: 3,
      sales: 1,
      stated: 1,
      statedInFile: 4,
      alreadyIn: 4, // a buy and a sale already recorded, a figure already stated, and a second figure for a day already stated
      older: 1,
      refused: 2,
      checked: ['INFY', 'SBIN'],
    });
  });
});

describe('stockRows — a stock’s purchases and sales, as the preview lists them', () => {
  const lot = (over: Partial<PlannedPosition['lots'][number]> = {}) => ({ acquiredOn: '2023-06-12' as const, quantity: '10', costMinor: 1_604_500n, commissionMinor: 0n, key: 'k', note: '', ...over });
  const sale = (over: Partial<PlannedPosition['disposals'][number]> = {}) => ({ disposedOn: '2024-10-04' as const, quantity: '10', proceedsMinor: 1_652_000n, commissionMinor: 0n, matchedPurchase: '2023-06-12' as const, key: 'k', note: '', ...over });
  const stock = (over: Partial<PlannedPosition> = {}): PlannedPosition => ({ source: 'zerodha', symbol: 'HDFCBANK', isin: null, currency: 'INR', lots: [], disposals: [], alreadyRecorded: { lots: 0, disposals: 0 }, alreadyLots: [], alreadySales: [], ...over });

  it('says each purchase and sale with its day and what it cost or fetched, and what first in, first out takes a sale from, as the broker says', () => {
    const rows = stockRows(stock({ lots: [lot()], disposals: [sale()] }));
    expect(rows).toEqual([
      { tag: 'writes', text: 'Bought 10 on 12 Jun 2023 for ₹16,045.00', detail: null },
      { tag: 'writes', text: 'Sold 10 on 4 Oct 2024 for ₹16,520.00', detail: 'First in, first out takes this sale from the purchase of 12 Jun 2023, as Zerodha says.' },
    ]);
  });

  it('puts each sale after the purchase it comes from, and the purchases no sale comes from last', () => {
    const rows = stockRows(
      stock({
        lots: [lot(), lot({ acquiredOn: '2024-02-02', quantity: '5', costMinor: 721_050n }), lot({ acquiredOn: '2025-01-01', quantity: '1', costMinor: 100n })],
        disposals: [sale(), sale({ disposedOn: '2025-01-20', quantity: '5', proceedsMinor: 824_000n, matchedPurchase: '2024-02-02' })],
      }),
    );
    expect(rows.map((row) => row.text)).toEqual([
      'Bought 10 on 12 Jun 2023 for ₹16,045.00',
      'Sold 10 on 4 Oct 2024 for ₹16,520.00',
      'Bought 5 on 2 Feb 2024 for ₹7,210.50',
      'Sold 5 on 20 Jan 2025 for ₹8,240.00',
      'Bought 1 on 1 Jan 2025 for ₹1.00',
    ]);
  });

  it('lists a buy the household already has, and says it is not written again', () => {
    const rows = stockRows(
      stock({
        disposals: [sale({ disposedOn: '2024-10-14', matchedPurchase: '2024-01-05' })],
        alreadyLots: [{ acquiredOn: '2024-01-05', quantity: '100', costMinor: 4_621_000n, commissionMinor: 0n }],
        alreadyRecorded: { lots: 1, disposals: 0 },
      }),
    );
    expect(rows[0]).toEqual({ tag: 'already', text: 'Bought 100 on 5 Jan 2024 for ₹46,210.00', detail: 'Already in. Not written again.' });
    expect(rows[1]?.tag).toBe('writes');
  });

  it('says a trade’s commission apart, plus on a buy and less on a sale, in dollars, and where the broker does not name the pairing says only what first in, first out does', () => {
    const rows = stockRows(
      stock({
        source: 'indmoney',
        symbol: 'MSFT',
        currency: 'USD',
        lots: [lot({ acquiredOn: '2025-08-12', quantity: '0.25', costMinor: 13_125n, commissionMinor: 25n })],
        disposals: [sale({ disposedOn: '2025-10-09', quantity: '0.1', proceedsMinor: 5_185n, commissionMinor: 25n, matchedPurchase: '2025-08-12' })],
      }),
    );
    expect(rows).toEqual([
      { tag: 'writes', text: 'Bought 0.25 on 12 Aug 2025 for $131.25', detail: '$131.00, plus $0.25 commission' },
      { tag: 'writes', text: 'Sold 0.1 on 9 Oct 2025 for $51.85', detail: '$52.10, less $0.25 commission. First in, first out takes this sale from the purchase of 12 Aug 2025.' },
    ]);
  });

  it('says nothing of a pairing for a sale the records cannot cover', () => {
    const rows = stockRows(stock({ source: 'indmoney', currency: 'USD', disposals: [sale({ matchedPurchase: null, proceedsMinor: 22_640n })] }));
    expect(rows[0]?.detail).toBeNull();
  });
});

describe('stockHeading — the count at the head of a stock', () => {
  const stock = (over: Partial<PlannedPosition> = {}): PlannedPosition => ({ source: 'zerodha', symbol: 'X', isin: null, currency: 'INR', lots: [], disposals: [], alreadyRecorded: { lots: 0, disposals: 0 }, alreadyLots: [], alreadySales: [], ...over });
  const one = { acquiredOn: '2024-01-05' as const, quantity: '1', costMinor: 1n, commissionMinor: 0n, key: 'k', note: '' };
  const sold = { disposedOn: '2024-02-05' as const, quantity: '1', proceedsMinor: 1n, commissionMinor: 0n, matchedPurchase: null, key: 'k', note: '' };

  it('counts what is written and what is already in', () => {
    expect(stockHeading(stock({ lots: [one, one], disposals: [sold, sold] }), false)).toBe('2 purchases · 2 sales');
    expect(stockHeading(stock({ disposals: [sold], alreadyRecorded: { lots: 1, disposals: 0 } }), false)).toBe('1 sale · 1 already in');
    expect(stockHeading(stock({ lots: [one] }), false)).toBe('1 purchase');
  });

  it('says check where a row has a note to check', () => {
    expect(stockHeading(stock({ lots: [one], disposals: [sold] }), true)).toBe('1 purchase · 1 sale · check');
  });
});
