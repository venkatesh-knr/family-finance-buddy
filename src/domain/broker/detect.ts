import type { ReadSheet } from '../export/workbook.ts';
import { tablesIn } from './common.ts';

/** Which broker's workbook this is, from its sheets and their headers; null for any other workbook. */
export type BrokerFile = 'zerodha_holdings' | 'zerodha_exits' | 'indmoney_holdings' | 'indmoney_trades';

const named = (sheets: readonly ReadSheet[], name: string): ReadSheet | undefined => sheets.find((sheet) => sheet.name.trim().toLowerCase() === name);

export function detectBroker(sheets: readonly ReadSheet[]): BrokerFile | null {
  if (sheets.some((sheet) => /^tradewise exits/i.test(sheet.name.trim()))) return 'zerodha_exits';
  for (const name of ['equity', 'mutual funds']) {
    const sheet = named(sheets, name);
    if (sheet !== undefined && tablesIn(sheet.rows, ['symbol', 'isin', 'average price']).length > 0) return 'zerodha_holdings';
  }
  const holdings = named(sheets, 'holdings report');
  if (holdings !== undefined && tablesIn(holdings.rows, ['symbol', 'quantity', '$ cost price']).length > 0) return 'indmoney_holdings';
  const trades = named(sheets, 'trades report');
  if (trades !== undefined && tablesIn(trades.rows, ['trade date', 'ticker', 'side']).length > 0) return 'indmoney_trades';
  return null;
}

/**
 * What a chosen workbook is to the broker import: a file it reads, a broker's tax summary it refuses by name (docs/decisions.md, "Broker files", 23 November 2026), or something else.
 *
 * A Zerodha tax P&L workbook carries the *Tradewise Exits* sheet beside its summaries, and that sheet is what the import reads, so such a workbook is the tradewise file: only a workbook with the
 * summaries and no tradewise sheet is a tax summary. INDmoney's US-stock tax workbook has the Schedule FA, FSI and TR sheets and Form 67, and none of the report sheets.
 */
export type Recognised = { readonly kind: BrokerFile } | { readonly kind: 'tax_workbook' } | { readonly kind: 'unknown' };

const TAX_SHEET = /^(schedule (fa|fsi|tr)\b|form 67\b|equity and non equity|f&o|currency|commodity|other debits and credits|open positions as of|ledger balances|dividends & interest)/i;

export function recogniseWorkbook(sheets: readonly ReadSheet[]): Recognised {
  const found = detectBroker(sheets);
  if (found !== null) return { kind: found };
  if (sheets.some((sheet) => TAX_SHEET.test(sheet.name.trim()) || tablesIn(sheet.rows, ['symbol', 'realized p&l']).length > 0)) return { kind: 'tax_workbook' };
  return { kind: 'unknown' };
}
