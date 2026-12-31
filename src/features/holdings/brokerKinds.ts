/**
 * Which new tickers are ETFs (docs/design/investments.md, part C; board BrokerImportShareOrEtf). Pure: the files read and what the household holds in, the question to ask out. No list of ETFs
 * is kept and nothing is looked up: the only evidence is the word ETF in INDmoney's own name, or in the Sector column of a Zerodha holdings file.
 */

import { instrumentKey } from '../../domain/broker/plan.ts';
import type { HeldRecord } from '../../domain/broker/preview.ts';
import type { ChosenFile } from './brokerImportModel.ts';

export interface TickerToAsk {
  readonly key: string;
  readonly symbol: string;
  /** INDmoney's own name for it, where a holdings file of this import gives one. */
  readonly name: string | null;
  /** Ticked beforehand: only where that name has the word ETF. */
  readonly ticked: boolean;
}

const SAYS_ETF = /\bETFs?\b/i;

/** What this import's holdings files say of each instrument: its name, and whether Zerodha calls it an ETF. */
function told(files: readonly ChosenFile[]): { readonly names: ReadonlyMap<string, string>; readonly zerodhaEtfs: ReadonlySet<string> } {
  const names = new Map<string, string>();
  const zerodhaEtfs = new Set<string>();
  for (const { read } of files) {
    if (!read.ok || read.what !== 'holdings') continue;
    for (const row of read.holdings) {
      if (row.name !== null && row.name !== row.symbol) names.set(instrumentKey(row), row.name);
      if (row.etf === true) zerodhaEtfs.add(instrumentKey(row));
    }
  }
  return { names, zerodhaEtfs };
}

/** The keys a Zerodha holdings file of this import calls ETFs: recorded as ETFs without asking. */
export const statedEtfs = (files: readonly ChosenFile[]): ReadonlySet<string> => told(files).zerodhaEtfs;

/** The instruments the files name that may be either: US tickers, and a tradewise ticker whose ISIN begins INF (a fund's, so perhaps an ETF). */
function candidates(files: readonly ChosenFile[]): Map<string, { symbol: string }> {
  const out = new Map<string, { symbol: string }>();
  for (const { read } of files) {
    if (!read.ok) continue;
    const rows =
      read.what === 'exits'
        ? read.exits.filter((row) => row.isin?.startsWith('INF') === true)
        : read.what === 'trades'
          ? read.trades.map((row) => ({ symbol: row.symbol, isin: null, currency: row.currency }))
          : read.holdings.filter((row) => row.instrument === 'us_stock');
    for (const row of rows) {
      const key = instrumentKey(row);
      if (!out.has(key)) out.set(key, { symbol: row.symbol });
    }
  }
  return out;
}

export function newTickersToAsk(files: readonly ChosenFile[], held: ReadonlyMap<string, HeldRecord>): TickerToAsk[] {
  const { names, zerodhaEtfs } = told(files);
  return [...candidates(files)]
    .filter(([key]) => !held.has(key) && !zerodhaEtfs.has(key))
    .map(([key, { symbol }]) => {
      const name = names.get(key) ?? null;
      return { key, symbol, name, ticked: name !== null && SAYS_ETF.test(name) };
    });
}

const RECORDED: Readonly<Record<string, string>> = { equity: 'a share', mutual_fund: 'a mutual fund', other: 'other' };

/** Instruments recorded as something else that a file calls ETFs (a gold ETF is recorded as gold, and is left alone). An import never changes one (IV-I11); this says so and where to. */
export function differingKinds(files: readonly ChosenFile[], held: ReadonlyMap<string, HeldRecord>): { readonly symbol: string; readonly sentence: string }[] {
  const out = new Map<string, { symbol: string; sentence: string }>();
  for (const { read } of files) {
    if (!read.ok || read.what !== 'holdings') continue;
    for (const row of read.holdings) {
      const key = instrumentKey(row);
      const recordedAs = RECORDED[held.get(key)?.kind ?? ''];
      if (recordedAs === undefined) continue;
      const said = row.etf === true ? 'Zerodha’s holdings file says ETF' : row.instrument === 'us_stock' && row.name !== null && SAYS_ETF.test(row.name) ? 'INDmoney’s name for it says ETF' : null;
      if (said !== null) out.set(key, { symbol: row.symbol, sentence: `recorded as ${recordedAs}, and ${said}. Change it in Edit holding.` });
    }
  }
  return [...out.values()];
}
