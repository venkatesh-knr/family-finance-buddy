/**
 * A chosen workbook, read into what the broker import can use, or a refusal with a sentence (docs/decisions.md, "Broker files" and "The broker import boards", 28 November 2026). Pure: the sheets
 * of a workbook in, a result out; nothing is read from a file or written anywhere here.
 *
 * A file is left out whole and not partly read: a row that did not read is how a column read the wrong way shows, and the readers refuse a file that does not check itself. So any problem the
 * reader reports leaves the file out, naming the first and counting the rest. The other files chosen with it go ahead.
 */

import { formatIsoDate, type IsoDate } from '../../lib/dates.ts';
import type { ReadSheet } from '../export/workbook.ts';
import type { BrokerExit, BrokerHolding, BrokerSource, BrokerTrade, Parsed } from './common.ts';
import { recogniseWorkbook } from './detect.ts';
import { parseIndmoneyHoldings, parseIndmoneyTrades } from './indmoney.ts';
import type { FileRefusal } from './preview.ts';
import { parseZerodhaExits, parseZerodhaHoldings } from './zerodha.ts';

interface Read {
  readonly ok: true;
  readonly broker: BrokerSource;
  /** What the file is, said once: *Zerodha holdings statement on 19 Nov 2026*. */
  readonly description: string;
  /** How many lines of it were read. */
  readonly lines: number;
  /** Lines the reader left out on purpose, each said in a sentence: a trade that was cancelled. They are not a column read the wrong way, so the file still goes ahead. */
  readonly skipped: readonly string[];
}

export type BrokerRead =
  | (Read & { readonly what: 'holdings'; readonly holdings: readonly BrokerHolding[] })
  | (Read & { readonly what: 'exits'; readonly exits: readonly BrokerExit[] })
  | (Read & { readonly what: 'trades'; readonly trades: readonly BrokerTrade[] })
  | { readonly ok: false; readonly refusal: FileRefusal };

const refuse = (why: string): BrokerRead => ({ ok: false, refusal: { kind: 'unreadable', why } });

/** A problem that is a line left out on purpose and said so, as against a line that did not read. */
const isSkipped = (problem: string): boolean => /so it is left out\.$/.test(problem);

/** The reader's problems as one sentence: the first, and how many more rows did not read. */
function problemSentence(problems: readonly string[]): string {
  const [first = '', ...rest] = problems;
  return rest.length === 0 ? first : `${first} ${String(rest.length)} more ${rest.length === 1 ? 'row also did' : 'rows also did'} not read.`;
}

/** The latest day any holding is as at, which is the day the statement is as on. */
const latestDay = (holdings: readonly BrokerHolding[]): IsoDate | null =>
  holdings.reduce<IsoDate | null>((latest, each) => (each.asOf !== null && (latest === null || each.asOf > latest) ? each.asOf : latest), null);

function holdingsDescription(broker: BrokerSource, holdings: readonly BrokerHolding[]): string {
  const day = latestDay(holdings);
  const noun = broker === 'zerodha' ? 'Zerodha holdings statement' : 'INDmoney holdings';
  return day === null ? noun : `${noun} on ${formatIsoDate(day)}`;
}

function finish<T>(parsed: Parsed<T>, build: (rows: readonly T[], skipped: readonly string[]) => BrokerRead): BrokerRead {
  const failed = parsed.problems.filter((problem) => !isSkipped(problem));
  if (failed.length > 0) return refuse(problemSentence(failed));
  if (parsed.rows.length === 0) return refuse('it has no lines to read.');
  return build(parsed.rows, parsed.problems.filter(isSkipped));
}

export function readBrokerWorkbook(sheets: readonly ReadSheet[]): BrokerRead {
  const found = recogniseWorkbook(sheets);
  switch (found.kind) {
    case 'tax_workbook':
    case 'unknown':
      return { ok: false, refusal: { kind: found.kind } };
    case 'zerodha_holdings':
      return finish(parseZerodhaHoldings(sheets), (holdings, skipped) => ({ ok: true, what: 'holdings', broker: 'zerodha', holdings, lines: holdings.length, skipped, description: holdingsDescription('zerodha', holdings) }));
    case 'indmoney_holdings':
      return finish(parseIndmoneyHoldings(sheets), (holdings, skipped) => ({ ok: true, what: 'holdings', broker: 'indmoney', holdings, lines: holdings.length, skipped, description: holdingsDescription('indmoney', holdings) }));
    case 'zerodha_exits':
      return finish(parseZerodhaExits(sheets), (exits, skipped) => ({ ok: true, what: 'exits', broker: 'zerodha', exits, lines: exits.length, skipped, description: 'Zerodha tradewise exits' }));
    case 'indmoney_trades':
      return finish(parseIndmoneyTrades(sheets), (trades, skipped) => ({ ok: true, what: 'trades', broker: 'indmoney', trades, lines: trades.length, skipped, description: 'INDmoney trades, US stocks in dollars' }));
  }
}
