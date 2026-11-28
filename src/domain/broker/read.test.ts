import { describe, expect, it } from 'vitest';
import type { Cell } from '../export/cells.ts';
import type { ReadSheet } from '../export/workbook.ts';
import { readBrokerWorkbook } from './read.ts';

/** A chosen workbook, read into what the import can use or a sentence for why it cannot (docs/decisions.md, "The broker import boards", 28 November 2026). Invented sheets. */

const blank = (count: number): Cell[][] => Array.from({ length: count }, () => []);

const HOLD_HEAD = ['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Quantity Discrepant', 'Quantity Long Term', 'Quantity Pledged (Margin)', 'Quantity Pledged (Loan)', 'Average Price', 'Previous Closing Price', 'Unrealized P&L', 'Unrealized P&L Pct.'];
const zerodhaHoldings = (...rows: Cell[][]): ReadSheet[] => [
  { name: 'Equity', rows: [['Equity Holdings Statement as on 2026-11-19'], ...blank(3), HOLD_HEAD, ...rows] },
];

const EXIT_HEAD = ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Quantity', 'Buy Value', 'Sell Value', 'Profit', 'Period of Holding', 'Fair Market Value', 'Taxable Profit', 'Turnover', 'Brokerage'];
const zerodhaExits = (...rows: Cell[][]): ReadSheet[] => [
  { name: 'Tradewise Exits from 2026-04-01', rows: [...blank(10), ['Tradewise Exits from 2026-04-01 to 2026-11-19'], ['Short Term trades'], EXIT_HEAD, ...rows, []] },
];

describe('readBrokerWorkbook', () => {
  it('reads a Zerodha holdings statement as holdings, saying which day and how many lines', () => {
    const read = readBrokerWorkbook(zerodhaHoldings(['INFY', 'INE009A01021', 'IT', 40, 0, 0, 0, 0, 1520.5, 1600, 3180, 5.2]));
    expect(read.ok).toBe(true);
    if (!read.ok || read.what !== 'holdings') throw new Error('expected holdings');
    expect(read.holdings).toHaveLength(1);
    expect(read.lines).toBe(1);
    expect(read.description).toBe('Zerodha holdings statement on 19 Nov 2026');
  });

  it('reads a tradewise file as exits', () => {
    const read = readBrokerWorkbook(zerodhaExits(['SAMPLE1', 'INE000A01010', '2026-05-04', '2026-08-10', 5, 500, 650.5, 150.5, 98, 0, 150.5, 650.5, 3]));
    expect(read.ok).toBe(true);
    if (!read.ok || read.what !== 'exits') throw new Error('expected exits');
    expect(read.exits).toHaveLength(1);
    expect(read.description).toBe('Zerodha tradewise exits');
  });

  it('leaves out a tax summary with the owner’s sentence', () => {
    const read = readBrokerWorkbook([{ name: 'Equity and Non Equity', rows: [] }, { name: 'F&O', rows: [] }]);
    expect(read).toEqual({ ok: false, refusal: { kind: 'tax_workbook' } });
  });

  it('leaves out a workbook it does not know', () => {
    expect(readBrokerWorkbook([{ name: 'Sheet1', rows: [['Date', 'Narration']] }])).toEqual({ ok: false, refusal: { kind: 'unknown' } });
  });

  it('leaves the whole file out where a row did not read, saying the first problem and how many more, and does not guess at the rest', () => {
    const read = readBrokerWorkbook(
      zerodhaExits(
        ['SAMPLE1', 'INE000A01010', 'not a date', '2026-08-10', 5, 500, 650.5, 150.5, 98, 0, 150.5, 650.5, 3],
        ['SAMPLE2', 'INE000A01028', 'also not', '2026-08-10', 5, 500, 650.5, 150.5, 98, 0, 150.5, 650.5, 3],
      ),
    );
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal.kind).toBe('unreadable');
    if (read.refusal.kind !== 'unreadable') return;
    expect(read.refusal.why).toMatch(/SAMPLE1.*date I cannot read\. 1 more row also did not read\.$/);
  });

  it('goes ahead with a trades report that has a cancelled trade, leaving that trade out and saying so, since a cancelled trade is not a column read wrong', () => {
    const read = readBrokerWorkbook([
      {
        name: 'Trades Report',
        rows: [
          ['Trades Report'],
          [],
          ['Trade Date', 'Ticker', 'Side', 'Quantity', '($) Price', '($) Amount', '($) Commission', 'Status', 'Broker'],
          ['2026-11-03', 'AAAA', 'BUY', 1.5, 100, 150, 0.05, 'FILLED', 'Broker'],
          ['2026-11-11', 'BBBB', 'BUY', 1, 50, 50, 0, 'CANCELLED', 'Broker'],
        ],
      },
    ]);
    expect(read.ok).toBe(true);
    if (!read.ok || read.what !== 'trades') throw new Error('expected trades');
    expect(read.trades).toHaveLength(1);
    expect(read.skipped).toEqual(['row 5: the BBBB trade on 2026-11-11 is CANCELLED, so it is left out.']);
  });

  it('leaves out a recognised file with nothing in it', () => {
    const read = readBrokerWorkbook(zerodhaHoldings());
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toEqual({ kind: 'unreadable', why: 'it has no lines to read.' });
  });
});
