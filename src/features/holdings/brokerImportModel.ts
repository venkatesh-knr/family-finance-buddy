/**
 * The broker import's preview, from the files that were read and what the household already holds (docs/decisions.md, "Broker files" and "The broker import boards", 28 November 2026;
 * docs/build-plan.md step 7c). Pure: the domain does the work (`src/domain/broker`), this puts one chosen set of files through it and shapes what the screen draws.
 *
 * Several files are one import. Every tradewise file is planned together, so a purchase that is in two of them is written once, and every trades file likewise; every holdings statement states
 * its quantities against what the holding already states, and where two files state the same holding the later day stands. A file that could not be read is left out and the rest go ahead.
 *
 * A line that is in more than one tradewise or trades file is read once, from the first file that has it: the same file chosen twice, or two files whose periods overlap, must not double a
 * quantity. Two identical lines inside one file are kept, since a file is the broker's own count of what happened.
 */

import { instrumentKey, planExits, planHoldings, planTrades, type PlanNote, type PlannedPosition, type PositionsPlan, type Refusal, type StatedPosition } from '../../domain/broker/plan.ts';
import { countFiles, previewStated, stockHeading, stockRows, writesStated, type Counts, type HeldRecord, type StatedLine, type StatedOutcome, type StockRow } from '../../domain/broker/preview.ts';
import type { BrokerRead } from '../../domain/broker/read.ts';
import { parseQuantity } from '../../lib/quantity.ts';
import { positionKey, type InstrumentSpec } from '../../repo/brokerImport.ts';
import { statedEtfs } from './brokerKinds.ts';

/** A file the person chose, read: its name, and what it read as or why it was left out. */
export interface ChosenFile {
  readonly name: string;
  readonly read: BrokerRead;
}

/** A stock from a tradewise or trades file: its rows, or the refusal that leaves it out whole. */
export interface StockCard {
  /** The kind of file it came from. */
  readonly from: 'exits' | 'trades';
  readonly symbol: string;
  readonly name: string | null;
  readonly heading: string;
  readonly rows: readonly StockRow[];
  readonly refusal: Refusal | null;
  readonly notes: readonly PlanNote[];
}

export interface BrokerPreview {
  /** The files that read, in the order chosen. */
  readonly accepted: readonly ChosenFile[];
  readonly stocks: readonly StockCard[];
  readonly stated: readonly StatedLine[];
  /** A holding left out for want of a date: said with the stocks refused. */
  readonly statedRefusals: readonly Refusal[];
  readonly counts: Counts;
  /** Lines that are in more than one tradewise or trades file, read once. */
  readonly repeated: number;
  /** Whether Import would write anything. */
  readonly hasWork: boolean;
  /** Whether there is a preview to go on to: at least one file read. */
  readonly canContinue: boolean;
  /** What the writer is given: only what is to be written. */
  readonly write: { readonly positions: readonly PlannedPosition[]; readonly stated: readonly StatedPosition[] };
}

const accepted = (files: readonly ChosenFile[]): ChosenFile[] => files.filter((file) => file.read.ok);

/**
 * The lines of several files, each line as often as the file that has it most: a file chosen twice, or two whose periods overlap, add nothing, while two purchases alike in one file are
 * both kept, and a second that only the later file has is kept too (IV-I9). Returns what was kept and how many were dropped.
 */
function once<T>(perFile: readonly (readonly T[])[], keyOf: (row: T) => string): { rows: T[]; dropped: number } {
  const kept = new Map<string, number>();
  const rows: T[] = [];
  let dropped = 0;
  for (const lines of perFile) {
    const mine = new Map<string, number>();
    for (const line of lines) {
      const key = keyOf(line);
      const at = (mine.get(key) ?? 0) + 1;
      mine.set(key, at);
      if (at <= (kept.get(key) ?? 0)) dropped += 1;
      else rows.push(line);
    }
    for (const [key, count] of mine) kept.set(key, Math.max(count, kept.get(key) ?? 0));
  }
  return { rows, dropped };
}

// A line's identity, with bigints written out so it can be compared.
const identity = (row: object): string => JSON.stringify(row, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value));

/** The instruments the files name, once each, so the household's records of them can be read. */
export function specsFor(files: readonly ChosenFile[]): InstrumentSpec[] {
  const specs = new Map<string, InstrumentSpec>();
  const add = (spec: InstrumentSpec): void => {
    const key = positionKey(spec);
    if (!specs.has(key)) specs.set(key, spec);
  };
  for (const { read } of files) {
    if (!read.ok) continue;
    if (read.what === 'exits') for (const row of read.exits) add({ symbol: row.symbol, isin: row.isin, name: null, kind: 'equity', currency: row.currency });
    else if (read.what === 'trades') for (const row of read.trades) add({ symbol: row.symbol, isin: null, name: null, kind: 'equity', currency: row.currency });
    else for (const row of read.holdings) add({ symbol: row.symbol, isin: row.isin, name: row.name, kind: row.instrument === 'mutual_fund' ? 'mutual_fund' : 'equity', currency: row.currency });
  }
  return [...specs.values()];
}

export function buildPreview(files: readonly ChosenFile[], held: ReadonlyMap<string, HeldRecord>, ticked: ReadonlySet<string> = new Set()): BrokerPreview {
  // ETF by the member's tick or a Zerodha file's own word; it says what a new instrument is made as, and changes none that is recorded (IV-I11).
  const etfs = new Set([...ticked, ...statedEtfs(files)]);
  const marked = <T extends { readonly isin: string | null; readonly symbol: string; readonly currency: 'INR' | 'USD' }>(each: T): T =>
    !held.has(instrumentKey(each)) && etfs.has(instrumentKey(each)) ? { ...each, etf: true } : each;
  const read = accepted(files);
  const exitLines = once(read.map(({ read: each }) => (each.ok && each.what === 'exits' ? each.exits : [])), identity);
  const tradeLines = once(read.map(({ read: each }) => (each.ok && each.what === 'trades' ? each.trades : [])), identity);
  const exits = exitLines.rows;
  const trades = tradeLines.rows;
  const holdings = read.flatMap(({ read: each }) => (each.ok && each.what === 'holdings' ? each.holdings : []));

  const exitsPlan: PositionsPlan = planExits({ exits, existing: held });
  const tradesPlan: PositionsPlan = planTrades({ trades, existing: held });
  const withKinds = (plan: PositionsPlan): PositionsPlan => ({ ...plan, positions: plan.positions.map(marked) });
  const exitsMarked = withKinds(exitsPlan);
  const tradesMarked = withKinds(tradesPlan);
  const plans = [exitsMarked, tradesMarked];

  // The order the file gave, so a refused stock stays where it was.
  const order = new Map<string, number>();
  for (const row of [...exits, ...trades]) if (!order.has(row.symbol)) order.set(row.symbol, order.size);

  // A name from any holdings statement in the import, for a stock a tradewise file names by symbol alone.
  const namedBy = new Map<string, string>();
  const namedBySymbol = new Map<string, string>();
  for (const each of holdings) {
    if (each.name === null || each.name === each.symbol) continue;
    namedBy.set(instrumentKey(each), each.name);
    namedBySymbol.set(each.symbol, each.name);
  }
  const nameOf = (key: string): string | null => held.get(key)?.name ?? namedBy.get(key) ?? null;

  const positions = plans.flatMap((plan) => plan.positions);
  const cardsOf = (plan: PositionsPlan, from: StockCard['from']): StockCard[] => [
    ...plan.positions.map((position) => {
      const own = plan.notes.filter((note) => note.symbol === position.symbol);
      return { from, symbol: position.symbol, name: nameOf(positionKey(position)), heading: stockHeading(position, own.length > 0), rows: stockRows(position), refusal: null, notes: own };
    }),
    ...plan.refusals.map((refusal) => ({ from, symbol: refusal.symbol, name: namedBySymbol.get(refusal.symbol) ?? null, heading: 'Refused', rows: [], refusal, notes: [] })),
  ];
  const cards: StockCard[] = [...cardsOf(exitsMarked, 'exits'), ...cardsOf(tradesMarked, 'trades')].sort((a, b) => (order.get(a.symbol) ?? 0) - (order.get(b.symbol) ?? 0));

  // Holdings: stated quantities. Where two files state one holding the later day stands (and the first of two on one day), so the writer is never given a figure the other would supersede.
  // The others are not dropped: each is listed and counted, saying why it is not written.
  const found = planHoldings(holdings);
  const planned = { ...found, stated: found.stated.map(marked) };
  const latest = new Map<string, StatedPosition>();
  for (const each of planned.stated) {
    const key = instrumentKey(each);
    const was = latest.get(key);
    if (was === undefined || each.asOf > was.asOf) latest.set(key, each);
  }
  const keptLines = new Map(previewStated([...latest.values()], held).map((line) => [instrumentKey(line.stated), line] as const));
  // Every line is accounted for: the one that stands is judged against what the holding already states, and any other for the same holding is older than it, the same as it, or a second figure for its day.
  const lines: StatedLine[] = planned.stated.map((each) => {
    const key = instrumentKey(each);
    const winner = latest.get(key) as StatedPosition;
    if (winner === each) return keptLines.get(key) as StatedLine;
    const outcome: StatedOutcome = each.asOf < winner.asOf ? 'older' : parseQuantity(each.quantity) === parseQuantity(winner.quantity) ? 'already_in' : 'differs';
    return { stated: each, outcome, onRecord: { quantity: winner.quantity, asOf: winner.asOf }, coveredQuantity: null, within: true };
  });

  return {
    accepted: read,
    stocks: cards,
    stated: lines,
    statedRefusals: planned.refusals,
    counts: countFiles({ plans, lines, refusals: planned.refusals }),
    hasWork: positions.some((position) => position.lots.length + position.disposals.length > 0) || lines.some((line) => writesStated(line.outcome)),
    repeated: exitLines.dropped + tradeLines.dropped,
    canContinue: read.length > 0,
    write: { positions, stated: lines.filter((line) => writesStated(line.outcome)).map((line) => line.stated) },
  };
}

/**
 * The fresh authenticator code an import asks for before it writes (docs/later.md, "A fresh authenticator code before an import"; ImportStatement asks the same, in the same words). An import writes
 * to the household's record, so the second factor the session already has is not enough: the code is presented again, and checked, before anything is written.
 */
export const CODE_PROBLEM = 'Enter the six-digit code from your authenticator app.';

/** Whether what was typed is a six-digit code (surrounding spaces ignored). Only the shape: whether it is the right code is the server's to say. */
export const isSixDigitCode = (code: string): boolean => /^\d{6}$/.test(code.trim());

/** What to say under the code field before the code is checked: nothing for a six-digit code, the sentence for anything else. */
export const codeProblem = (code: string): string | null => (isSixDigitCode(code) ? null : CODE_PROBLEM);

/** Whether Import can be pressed: there is something to write, nothing is already being written, and the code has the shape of one. */
export const canImport = (state: { readonly hasWork: boolean; readonly busy: boolean; readonly code: string }): boolean => state.hasWork && !state.busy && isSixDigitCode(state.code);

const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** What is said under the list of chosen files about those that cannot be used: which are left out, and that the rest go ahead; or that nothing can be imported. Null where every file reads. */
export function leftOutSentence(files: readonly ChosenFile[]): string | null {
  const refused = files.filter((file) => !file.read.ok);
  if (refused.length === 0) return null;
  const read = files.length - refused.length;
  const tax = refused.filter((file) => !file.read.ok && file.read.refusal.kind === 'tax_workbook');
  if (read === 0) return tax.length > 0 ? 'Nothing here can be imported. Choose the tradewise exits or the trades file from the same broker.' : 'Nothing here can be imported.';
  const goAhead = read === 1 ? 'The other file goes ahead.' : 'The others go ahead.';
  if (refused.length === 1) return `${refused[0]?.name ?? ''} is left out. ${goAhead}`;
  if (tax.length === refused.length) return `The ${WORD[refused.length] ?? String(refused.length)} tax summaries are left out. ${goAhead}`;
  return `${String(refused.length)} files are left out. ${goAhead}`;
}
