import { describe, expect, it } from 'vitest';
import type { Cell } from '../../domain/export/cells.ts';
import type { ReadSheet } from '../../domain/export/workbook.ts';
import { readBrokerWorkbook } from '../../domain/broker/read.ts';
import type { HeldRecord } from '../../domain/broker/preview.ts';
import { parseQuantity } from '../../lib/quantity.ts';
import { buildPreview, canImport, CODE_PROBLEM, codeProblem, isSixDigitCode, leftOutSentence, specsFor, type ChosenFile } from './brokerImportModel.ts';

/** The broker import's preview, from files that were read and what the household already has (docs/decisions.md, "The broker import boards", 28 November 2026). Invented sheets. */

const blank = (count: number): Cell[][] => Array.from({ length: count }, () => []);
const EXIT_HEAD = ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Quantity', 'Buy Value', 'Sell Value', 'Profit', 'Period of Holding', 'Fair Market Value', 'Taxable Profit', 'Turnover', 'Brokerage'];
const exitsSheet = (...rows: Cell[][]): ReadSheet[] => [{ name: 'Tradewise Exits from 2026-04-01', rows: [...blank(10), ['Tradewise Exits'], ['Short Term trades'], EXIT_HEAD, ...rows, []] }];
const HOLD_HEAD = ['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Quantity Discrepant', 'Quantity Long Term', 'Quantity Pledged (Margin)', 'Quantity Pledged (Loan)', 'Average Price', 'Previous Closing Price', 'Unrealized P&L', 'Unrealized P&L Pct.'];
const holdingsSheet = (...rows: Cell[][]): ReadSheet[] => [{ name: 'Equity', rows: [['Equity Holdings Statement as on 2026-11-19'], ...blank(3), HOLD_HEAD, ...rows] }];

const file = (name: string, sheets: ReadSheet[]): ChosenFile => ({ name, read: readBrokerWorkbook(sheets) });
const none: ReadonlyMap<string, HeldRecord> = new Map();
const held = (key: string, record: Partial<HeldRecord>): ReadonlyMap<string, HeldRecord> => new Map([[key, { lots: [], disposals: [], name: null, stated: null, ...record }]]);

const exitRow = (symbol: string, isin: string, entry: string, exit: string, quantity: number, buy: number, sell: number): Cell[] => [symbol, isin, entry, exit, quantity, buy, sell, sell - buy, 100, 0, sell - buy, sell, 1];

describe('specsFor — the instruments a set of files names, for reading what the household has', () => {
  it('names each instrument once, by what the file knows of it', () => {
    const files = [
      file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000), exitRow('INFY', 'INE009A01021', '2024-02-05', '2025-03-11', 1, 1500, 1800))),
      file('holdings.xlsx', holdingsSheet(['TCS', 'INE467B01029', 'IT', 10, 0, 0, 0, 0, 3402.75, 3500, 970, 2.8])),
    ];
    expect(specsFor(files).map((spec) => [spec.symbol, spec.isin, spec.kind, spec.currency])).toEqual([
      ['INFY', 'INE009A01021', 'equity', 'INR'],
      ['TCS', 'INE467B01029', 'equity', 'INR'],
    ]);
  });

  it('names nothing for a file that was left out', () => {
    expect(specsFor([{ name: 'tax.xlsx', read: { ok: false, refusal: { kind: 'tax_workbook' } } }])).toEqual([]);
  });
});

describe('buildPreview', () => {
  it('lists a stock from a tradewise file with its rows, and counts what it writes', () => {
    const preview = buildPreview([file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000)))], none);
    expect(preview.stocks).toHaveLength(1);
    expect(preview.stocks[0]).toMatchObject({ symbol: 'INFY', heading: '1 purchase · 1 sale', refusal: null });
    expect(preview.stocks[0]?.rows.map((row) => row.tag)).toEqual(['writes', 'writes']);
    expect(preview.counts).toMatchObject({ purchases: 1, sales: 1, refused: 0 });
    expect(preview.hasWork).toBe(true);
  });

  it('says which kind of file a stock came from, so the screen can put it under that file', () => {
    const preview = buildPreview(
      [
        file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000))),
        file('trades.xlsx', [{ name: 'Trades Report', rows: [['Trades Report'], [], [], [], [], [], ['Trade Date', 'Ticker', 'Side', 'Quantity', '($) Price', '($) Amount', '($) Commission', 'Status', 'Broker'], ['2025-03-03', 'VOO', 'BUY', 1, 100, 100, 0, 'FILLED', 'Broker']] }]),
      ],
      none,
    );
    expect(preview.stocks.map((stock) => [stock.symbol, stock.from])).toEqual([
      ['INFY', 'exits'],
      ['VOO', 'trades'],
    ]);
  });

  it('refuses a stock whole with its sentence and still goes ahead with the others', () => {
    const preview = buildPreview(
      [file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000), exitRow('TCS', 'INE467B01029', '2024-01-05', '2025-03-10', 5, 15000, 18000)))],
      held('INE009A01021', { lots: [{ id: 'old', acquiredOn: '2023-06-01', quantity: parseQuantity('10'), costMinor: 1_000_000n }] }),
    );
    const refused = preview.stocks.find((stock) => stock.symbol === 'INFY');
    expect(refused?.refusal).toMatchObject({ kind: 'pairing', fifoDate: '2023-06-01' });
    expect(refused?.rows).toEqual([]);
    expect(preview.stocks.find((stock) => stock.symbol === 'TCS')?.refusal).toBeNull();
    expect(preview.counts).toMatchObject({ purchases: 1, sales: 1, refused: 1 });
    expect(preview.write.positions.map((position) => position.symbol)).toEqual(['TCS']);
  });

  it('writes nothing for the same file again', () => {
    const first = buildPreview([file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000)))], none);
    const position = first.write.positions[0];
    const existing = held('INE009A01021', {
      lots: (position?.lots ?? []).map((lot) => ({ id: 'l', acquiredOn: lot.acquiredOn, quantity: parseQuantity(lot.quantity), costMinor: lot.costMinor })),
      disposals: (position?.disposals ?? []).map((sale) => ({ id: 'd', disposedOn: sale.disposedOn, quantity: parseQuantity(sale.quantity), proceedsMinor: sale.proceedsMinor })),
    });
    const again = buildPreview([file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000)))], existing);
    expect(again.counts).toMatchObject({ purchases: 0, sales: 0, alreadyIn: 2 });
    expect(again.hasWork).toBe(false);
    expect(again.write.positions[0]?.lots ?? []).toEqual([]);
  });

  it('reads a line that two tradewise files both have once, so the same file chosen twice does not double a quantity', () => {
    const row = exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000);
    const preview = buildPreview([file('a.xlsx', exitsSheet(row)), file('b.xlsx', exitsSheet(row))], none);
    expect(preview.counts).toMatchObject({ purchases: 1, sales: 1 });
    expect(preview.repeated).toBe(1);
    expect(preview.write.positions[0]?.lots[0]?.quantity).toBe('10');
  });

  it('keeps two identical lines of one file, which the broker counted as two', () => {
    const row = exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000);
    const preview = buildPreview([file('a.xlsx', exitsSheet(row, row))], none);
    expect(preview.repeated).toBe(0);
    expect(preview.write.positions[0]?.lots[0]?.quantity).toBe('20');
  });

  it('reads the lines of different files together', () => {
    const preview = buildPreview(
      [file('a.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000))), file('b.xlsx', exitsSheet(exitRow('TCS', 'INE467B01029', '2024-01-05', '2025-03-10', 5, 15000, 18000)))],
      none,
    );
    expect(preview.stocks.map((stock) => stock.symbol)).toEqual(['INFY', 'TCS']);
    expect(preview.repeated).toBe(0);
  });

  it('states a quantity as new, replacing, already in or older against what the holding states, and writes only the first two', () => {
    const files = [
      file(
        'holdings.xlsx',
        holdingsSheet(
          ['INFY', 'INE009A01021', 'IT', 40, 0, 0, 0, 0, 1520.5, 1600, 3180, 5.2],
          ['TCS', 'INE467B01029', 'IT', 10, 0, 0, 0, 0, 3402.75, 3500, 970, 2.8],
          ['HDFCBANK', 'INE040A01034', 'Bank', 25, 0, 0, 0, 0, 1612.1, 1700, 2000, 4],
          ['ITC', 'INE154A01025', 'FMCG', 100, 0, 0, 0, 0, 400, 420, 2000, 5],
        ),
      ),
    ];
    const existing = new Map<string, HeldRecord>([
      ['INE009A01021', { lots: [], disposals: [], name: null, stated: { quantity: '20', asOf: '2026-09-30' } }],
      ['INE040A01034', { lots: [], disposals: [], name: null, stated: { quantity: '25', asOf: '2026-11-19' } }],
      ['INE154A01025', { lots: [], disposals: [], name: null, stated: { quantity: '90', asOf: '2026-11-22' } }],
    ]);
    const preview = buildPreview(files, existing);
    expect(preview.stated.map((line) => [line.stated.symbol, line.outcome])).toEqual([
      ['INFY', 'replaces'],
      ['TCS', 'new'],
      ['HDFCBANK', 'already_in'],
      ['ITC', 'older'],
    ]);
    expect(preview.write.stated.map((stated) => stated.symbol)).toEqual(['INFY', 'TCS']);
    expect(preview.counts).toMatchObject({ stated: 2, statedInFile: 4, alreadyIn: 1, older: 1 });
  });

  const statement = (name: string, day: string, quantity: number) => file(name, [{ name: 'Equity', rows: [[`Equity Holdings Statement as on ${day}`], ...blank(3), HOLD_HEAD, ['INFY', 'INE009A01021', 'IT', quantity, 0, 0, 0, 0, 1520.5, 1600, 3180, 5.2]] }]);

  it('writes the later figure where two files state the same holding, and lists the earlier as older, so it is counted and not lost', () => {
    const preview = buildPreview([statement('a.xlsx', '2026-09-30', 30), statement('b.xlsx', '2026-11-19', 40)], none);
    expect(preview.stated.map((line) => [line.stated.quantity, line.outcome, line.within ?? false])).toEqual([
      ['30', 'older', true],
      ['40', 'new', false],
    ]);
    expect(preview.write.stated.map((stated) => stated.quantity)).toEqual(['40']);
    expect(preview.counts).toMatchObject({ stated: 1, statedInFile: 2, older: 1 });
  });

  it('keeps the first of two different figures for one day, and says the second is not written', () => {
    const preview = buildPreview([statement('a.xlsx', '2026-11-19', 40), statement('b.xlsx', '2026-11-19', 41)], none);
    expect(preview.stated.map((line) => [line.stated.quantity, line.outcome])).toEqual([
      ['40', 'new'],
      ['41', 'differs'],
    ]);
    expect(preview.write.stated.map((stated) => stated.quantity)).toEqual(['40']);
  });

  it('says the same holdings file chosen twice is already in the second time', () => {
    const preview = buildPreview([statement('a.xlsx', '2026-11-19', 40), statement('b.xlsx', '2026-11-19', 40)], none);
    expect(preview.stated.map((line) => line.outcome)).toEqual(['new', 'already_in']);
    expect(preview.counts).toMatchObject({ stated: 1, statedInFile: 2, alreadyIn: 1 });
  });

  it('names a stock from a tradewise file by the name a holdings file in the same import gives it', () => {
    const preview = buildPreview(
      [
        file('exits.xlsx', exitsSheet(exitRow('INFY', 'INE009A01021', '2024-01-05', '2025-03-10', 10, 15000, 18000))),
        file('holdings.xlsx', [{ name: 'Mutual Funds', rows: [['Mutual Funds Holdings Statement as on 2026-11-19'], ...blank(3), ['Symbol', 'ISIN', 'Instrument Type', 'Quantity Available', 'Quantity Discrepant', 'Quantity Pledged (Margin)', 'Quantity Pledged (Loan)', 'Average Price', 'Previous Closing Price', 'Unrealized P&L', 'Unrealized P&L Pct.'], ['Some Fund', 'INF000A00001', 'MF', 10, 0, 0, 0, 58.42, 60, 1, 1]] }]),
      ],
      none,
    );
    expect(preview.stocks[0]?.name).toBeNull();
    const withName = buildPreview(
      [
        file('exits.xlsx', exitsSheet(exitRow('Some Fund', 'INF000A00001', '2024-01-05', '2025-03-10', 10, 15000, 18000))),
        file('holdings.xlsx', [{ name: 'Mutual Funds', rows: [['Mutual Funds Holdings Statement as on 2026-11-19'], ...blank(3), ['Symbol', 'ISIN', 'Instrument Type', 'Quantity Available', 'Quantity Discrepant', 'Quantity Pledged (Margin)', 'Quantity Pledged (Loan)', 'Average Price', 'Previous Closing Price', 'Unrealized P&L', 'Unrealized P&L Pct.'], ['Some Fund', 'INF000A00001', 'MF', 10, 0, 0, 0, 58.42, 60, 1, 1]] }]),
      ],
      held('INF000A00001', { name: 'Some Fund - Direct Growth' }),
    );
    expect(withName.stocks[0]?.name).toBe('Some Fund - Direct Growth');
  });

  it('counts the stocks to check, and notes the stock the note is on', () => {
    const preview = buildPreview([file('exits.xlsx', exitsSheet(exitRow('SBIN', 'INE062A01020', '2017-11-15', '2024-07-18', 20, 6624, 17448)))], none);
    expect(preview.counts.checked).toEqual(['SBIN']);
    expect(preview.stocks[0]?.heading).toBe('1 purchase · 1 sale · check');
    expect(preview.stocks[0]?.notes).toEqual([{ kind: 'before_2018', symbol: 'SBIN', boughtOn: '2017-11-15' }]);
  });

  it('has nothing to write when every file was left out, so there is no Next', () => {
    const preview = buildPreview([{ name: 'tax.xlsx', read: { ok: false, refusal: { kind: 'tax_workbook' } } }], none);
    expect(preview.accepted).toEqual([]);
    expect(preview.hasWork).toBe(false);
    expect(preview.canContinue).toBe(false);
  });

  it('can continue with a file that read, even where everything in it is already in, so the person sees why', () => {
    const preview = buildPreview([file('holdings.xlsx', holdingsSheet(['INFY', 'INE009A01021', 'IT', 40, 0, 0, 0, 0, 1520.5, 1600, 3180, 5.2]))], held('INE009A01021', { stated: { quantity: '40', asOf: '2026-11-19' } }));
    expect(preview.canContinue).toBe(true);
    expect(preview.hasWork).toBe(false);
  });
});

describe('leftOutSentence — what is said of the files that cannot be used, and of the rest', () => {
  const ok = (name: string): ChosenFile => file(name, holdingsSheet(['INFY', 'INE009A01021', 'IT', 40, 0, 0, 0, 0, 1520.5, 1600, 3180, 5.2]));
  const taxFile = (name: string): ChosenFile => ({ name, read: { ok: false, refusal: { kind: 'tax_workbook' } } });
  const unknownFile = (name: string): ChosenFile => ({ name, read: { ok: false, refusal: { kind: 'unknown' } } });

  it('says nothing where every file reads', () => {
    expect(leftOutSentence([ok('a.xlsx'), ok('b.xlsx')])).toBeNull();
    expect(leftOutSentence([])).toBeNull();
  });

  it('names the one file left out, and says the other goes ahead', () => {
    expect(leftOutSentence([ok('holdings.xlsx'), unknownFile('bank-export.xlsx')])).toBe('bank-export.xlsx is left out. The other file goes ahead.');
  });

  it('counts two tax summaries among files that go ahead', () => {
    expect(leftOutSentence([ok('tradewise.xlsx'), taxFile('tax-pnl.xlsx'), taxFile('tax_us-stocks.xlsx')])).toBe('The two tax summaries are left out. The other file goes ahead.');
  });

  it('counts files left out of several, and says the others go ahead', () => {
    expect(leftOutSentence([ok('a.xlsx'), ok('b.xlsx'), unknownFile('c.xlsx'), taxFile('d.xlsx')])).toBe('2 files are left out. The others go ahead.');
  });

  it('says nothing can be imported where every file is left out, and what to choose where one was a tax summary', () => {
    expect(leftOutSentence([taxFile('tax-pnl.xlsx')])).toBe('Nothing here can be imported. Choose the tradewise exits or the trades file from the same broker.');
    expect(leftOutSentence([unknownFile('bank.xlsx')])).toBe('Nothing here can be imported.');
  });
});

describe('the fresh authenticator code before Import, as ImportStatement asks it', () => {
  it('takes six digits, and ignores spaces around them', () => {
    expect(isSixDigitCode('123456')).toBe(true);
    expect(isSixDigitCode('  123456 ')).toBe(true);
  });

  it('refuses anything else: too short, too long, letters, a space inside, nothing', () => {
    for (const code of ['', '12345', '1234567', '12345a', '123 456', 'abcdef', '１２３４５６']) expect(isSixDigitCode(code), JSON.stringify(code)).toBe(false);
  });

  it('says the same sentence ImportStatement does, and nothing for a code of the right shape', () => {
    expect(CODE_PROBLEM).toBe('Enter the six-digit code from your authenticator app.');
    expect(codeProblem('12345')).toBe(CODE_PROBLEM);
    expect(codeProblem('123456')).toBeNull();
  });

  it('offers Import only with work to write, nothing being written, and a code of the right shape', () => {
    expect(canImport({ hasWork: true, busy: false, code: '123456' })).toBe(true);
    expect(canImport({ hasWork: true, busy: false, code: '' })).toBe(false);
    expect(canImport({ hasWork: true, busy: false, code: '12345' })).toBe(false);
    expect(canImport({ hasWork: false, busy: false, code: '123456' })).toBe(false);
    expect(canImport({ hasWork: true, busy: true, code: '123456' })).toBe(false);
  });
});
