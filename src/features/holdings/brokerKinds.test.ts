import { describe, expect, it } from 'vitest';
import type { Cell } from '../../domain/export/cells.ts';
import type { ReadSheet } from '../../domain/export/workbook.ts';
import type { HeldRecord } from '../../domain/broker/preview.ts';
import { readBrokerWorkbook } from '../../domain/broker/read.ts';
import { instrumentRow, specOfPosition, specOfStated } from '../../repo/brokerImport.ts';
import { buildPreview, type ChosenFile } from './brokerImportModel.ts';
import { differingKinds, newTickersToAsk } from './brokerKinds.ts';

/** Which new tickers are ETFs (docs/design/investments.md, part C; board BrokerImportShareOrEtf). Every name and figure is invented. */

const file = (name: string, sheets: ReadSheet[]): ChosenFile => ({ name, read: readBrokerWorkbook(sheets) });
const holdings = (...rows: Cell[][]) =>
  file('holdings.xlsx', [{ name: 'Holdings Report', rows: [['As Of Date', '2026-11-19'], [], ['Symbol', 'Name', 'Quantity', '($) Cost Price', '($) Invested Value'], ...rows] }]);
const trades = (...symbols: string[]) =>
  file('trades.xlsx', [{ name: 'Trades Report', rows: [['Trade Date', 'Ticker', 'Side', 'Quantity', '($) Price', '($) Amount', '($) Commission', 'Status'], ...symbols.map((symbol): Cell[] => ['2026-11-03', symbol, 'BUY', 1, 100, 100, 0, 'FILLED'])] }]);
const zerodha = (symbol: string, isin: string, sector: string) =>
  file('z.xlsx', [{ name: 'Equity', rows: [['Equity Holdings Statement as on 2026-11-19'], ['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Average Price'], [symbol, isin, sector, 10, 100]] }]);
const exits = (symbol: string, isin: string) =>
  file('x.xlsx', [{ name: 'Tradewise Exits', rows: [['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Quantity', 'Buy Value', 'Sell Value', 'Profit'], [symbol, isin, '2024-01-05', '2025-03-10', 1, 100, 110, 10]] }]);

const none: ReadonlyMap<string, HeldRecord> = new Map();
const recorded = (key: string, kind: string): ReadonlyMap<string, HeldRecord> => new Map([[key, { lots: [], disposals: [], name: null, stated: null, kind }]]);

describe('newTickersToAsk', () => {
  it('IV-I10 — asks about each new US ticker once, ticking only where INDmoney’s own name says ETF', () => {
    const asked = newTickersToAsk([holdings(['ZZZ', 'Sample Index ETF', 1, 100, 100], ['YYY', 'Sample Corp', 1, 100, 100]), trades('ZZZ', 'XXX')], none);
    expect(asked.map((each) => [each.symbol, each.name, each.ticked])).toEqual([
      ['ZZZ', 'Sample Index ETF', true],
      ['YYY', 'Sample Corp', false],
      ['XXX', null, false],
    ]);
  });

  it('IV-I10 — does not take ETF from inside another word', () => {
    expect(newTickersToAsk([holdings(['YYY', 'Netflix Sample', 1, 100, 100])], none)[0]?.ticked).toBe(false);
  });

  it('IV-I10 — asks nothing about a ticker already recorded', () => {
    expect(newTickersToAsk([trades('ZZZ')], recorded('USD ZZZ', 'equity'))).toEqual([]);
  });

  it('IV-I10 — asks about a new tradewise ticker whose ISIN begins INF, and no other', () => {
    expect(newTickersToAsk([exits('SAMPLEBEES', 'INF000A01010'), exits('SAMPLE', 'INE000A01010')], none).map((each) => each.symbol)).toEqual(['SAMPLEBEES']);
  });

  it('IV-I10 — does not ask where a Zerodha holdings file already says ETF', () => {
    expect(newTickersToAsk([zerodha('SAMPLEBEES', 'INF000A01010', 'ETF'), exits('SAMPLEBEES', 'INF000A01010')], none)).toEqual([]);
  });
});

describe('the kind that is written', () => {
  const kindsOf = (files: ChosenFile[], ticked: ReadonlySet<string>) => {
    const { write } = buildPreview(files, none, ticked);
    return [...write.positions.map((each) => instrumentRow('h', specOfPosition(each)).kind), ...write.stated.map((each) => instrumentRow('h', specOfStated(each)).kind)];
  };

  it('IV-I10 — records a ticked ticker as an ETF from either file, and an unticked one as a share', () => {
    const files = [holdings(['ZZZ', 'Sample Index ETF', 1, 100, 100]), trades('ZZZ', 'YYY')];
    expect(kindsOf(files, new Set(['USD ZZZ']))).toEqual(['etf', 'equity', 'etf']);
  });

  it('IV-I10 — records what a Zerodha holdings file calls ETF as one without being ticked, in every file of the import', () => {
    expect(kindsOf([zerodha('SAMPLEBEES', 'INF000A01010', 'ETF'), exits('SAMPLEBEES', 'INF000A01010')], new Set())).toEqual(['etf', 'etf']);
  });

  it('IV-I10 — says the kind in the stock’s heading', () => {
    expect(buildPreview([trades('ZZZ')], none, new Set(['USD ZZZ'])).stocks[0]?.heading).toBe('ETF · 1 purchase');
  });
});

describe('differingKinds', () => {
  it('IV-I11 — says a recorded share that INDmoney names as an ETF, and where to change it', () => {
    expect(differingKinds([holdings(['ZZZ', 'Sample Index ETF', 1, 100, 100])], recorded('USD ZZZ', 'equity'))).toEqual([
      { symbol: 'ZZZ', sentence: 'recorded as a share, and INDmoney’s name for it says ETF. Change it in Edit holding.' },
    ]);
  });

  it('IV-I11 — says so of a recorded fund or other instrument too, but not of a gold ETF', () => {
    const files = [holdings(['ZZZ', 'Sample Index ETF', 1, 100, 100])];
    expect(differingKinds(files, recorded('USD ZZZ', 'other'))[0]?.sentence).toMatch(/^recorded as other,/);
    expect(differingKinds(files, recorded('USD ZZZ', 'mutual_fund'))[0]?.sentence).toMatch(/^recorded as a mutual fund,/);
    expect(differingKinds(files, recorded('USD ZZZ', 'gold'))).toEqual([]);
  });

  it('IV-I9 — says which row is a second purchase of the same day', () => {
    const rows = buildPreview([trades('ZZZ', 'ZZZ')], none).stocks[0]?.rows ?? [];
    expect(rows.map((row) => row.detail)).toEqual([null, 'A second purchase that day']);
  });

  it('IV-I11 — says nothing where the record and the file agree', () => {
    expect(differingKinds([holdings(['ZZZ', 'Sample Index ETF', 1, 100, 100])], recorded('USD ZZZ', 'etf'))).toEqual([]);
  });
});
