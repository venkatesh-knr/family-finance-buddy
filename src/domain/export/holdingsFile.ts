/**
 * A member's own holdings as one file (docs/design/investments.md, part A).
 *
 * Pure: the rows and the time go in, the file and what the preview says about it come out. The input types name only what the file
 * may carry, so a name, an account or a note has no way in (IV-I2); the builder also copies field by field and never spreads a row.
 */

import { formatIsoDate, type IsoDate } from '../../lib/dates.ts';
import type { Money } from '../../lib/money.ts';
import { formatQuantity, parseQuantity } from '../../lib/quantity.ts';
import { matchFifo, openPosition, type FifoResult } from '../lots.ts';
import { historyOf, unitsHeld, type History } from '../position.ts';

export interface ExportHolding {
  readonly id: string;
  readonly memberId: string;
  readonly isPrivate: boolean;
  readonly isArchived: boolean;
  readonly quantity: string;
  readonly stated: { readonly quantity: string; readonly asOf: IsoDate } | null;
  readonly instrument: {
    readonly kind: string;
    readonly goldForm: string | null;
    readonly name: string;
    readonly symbol: string | null;
    readonly isin: string | null;
    readonly currency: string;
  };
}

export interface HoldingsInput {
  readonly memberId: string;
  readonly now: Date;
  readonly holdings: readonly ExportHolding[];
  readonly lots: readonly { readonly id: string; readonly holdingId: string; readonly acquiredOn: IsoDate; readonly quantity: string; readonly cost: Money; readonly kind: string }[];
  readonly disposals: readonly { readonly id: string; readonly holdingId: string; readonly disposedOn: IsoDate; readonly quantity: string; readonly proceeds: Money }[];
  readonly valuations: readonly { readonly holdingId: string; readonly date: IsoDate; readonly amount: Money }[];
}

export type FileKind = 'stock' | 'mutual_fund' | 'etf';

export interface FileHolding {
  readonly ref: string;
  readonly kind: FileKind;
  readonly market: 'IN' | 'US';
  readonly isin: string | null;
  readonly amfi_code: null;
  readonly ticker: string | null;
  readonly exchange: null;
  readonly name: string;
  readonly currency: string;
  readonly quantity: string;
  readonly latest_value: { readonly amount_minor: number; readonly date: IsoDate } | null;
  readonly purchases_complete: boolean;
  readonly incomplete_reason: string | null;
  readonly lots: readonly { readonly date: IsoDate; readonly quantity: string; readonly cost_minor: number | null }[];
}

export interface HoldingsFile {
  readonly format: 'famfinast-holdings';
  readonly version: 1;
  readonly exported_at: string;
  readonly holdings: readonly FileHolding[];
  readonly left_out: readonly { readonly kind: string; readonly reason: string }[];
}

export interface HoldingsPreview {
  readonly total: number;
  readonly stock: number;
  readonly mutualFund: number;
  readonly etf: number;
  /** Gold funds among the mutual funds, which the preview says. */
  readonly goldFunds: number;
  readonly usCount: number;
  readonly privateCount: number;
  readonly incomplete: readonly { readonly name: string; readonly reason: string }[];
  readonly noIsin: readonly string[];
  /** Complete, with no statement to check the purchases against. */
  readonly unchecked: number;
}

const IST_OFFSET_MS = 330 * 60_000;

/** The moment as India writes it, which is what the file and its name carry. */
function inIndia(now: Date): string {
  return `${new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 19)}+05:30`;
}

export function holdingsFileName(now: Date): string {
  return `famfinast-holdings-${inIndia(now).slice(0, 10)}.json`;
}

function kindOf(instrument: ExportHolding['instrument']): FileKind | null {
  if (instrument.kind === 'equity') return 'stock';
  if (instrument.kind === 'etf') return 'etf';
  if (instrument.kind === 'mutual_fund') return 'mutual_fund';
  if (instrument.kind === 'gold' && instrument.goldForm === 'etf') return 'etf';
  if (instrument.kind === 'gold' && instrument.goldForm === 'fund') return 'mutual_fund';
  return null;
}

/** A JSON number holds minor units exactly only up to 2^53; past that the file is refused and not written wrong. */
function minor(amount: bigint): number {
  const value = Number(amount);
  if (!Number.isSafeInteger(value)) throw new Error('A figure is too large to write to the file exactly.');
  return value;
}

/** A gift, a transfer or an ESOP at nil is a cost nobody recorded. A bonus at nil cost is its true cost. */
function hasNoCost(lot: HoldingsInput['lots'][number]): boolean {
  return lot.cost.minor === 0n && (lot.kind === 'gift' || lot.kind === 'transfer' || lot.kind === 'esop');
}

function reasons(lots: HoldingsInput['lots'], sales: HoldingsInput['disposals'], matched: FifoResult, history: History): string[] {
  if (lots.length === 0) return ['No purchases are recorded.'];

  const found: string[] = [];
  for (const short of matched.shortfalls) {
    const sale = sales.find((row) => row.id === short.disposalId);
    if (sale === undefined) continue;
    const on = formatIsoDate(sale.disposedOn);
    found.push(
      short.reason === 'currency-mismatch'
        ? `A sale of ${formatQuantity(short.quantity)} on ${on} is in another currency than its purchases.`
        : `A sale of ${formatQuantity(short.quantity)} on ${on} has no purchase.`,
    );
  }
  // Sales beyond the purchases leave a negative count, which says nothing the sale above has not.
  if ((history.kind === 'short' || history.kind === 'over') && history.lotUnits >= 0n) {
    found.push(
      `Your purchases come to ${formatQuantity(history.lotUnits)} units; the statement of ${formatIsoDate(history.asOf)} says ${formatQuantity(history.statedUnits)}.`,
    );
  }
  if (matched.open.some((open) => open.quantity > 0n && lots.some((lot) => lot.id === open.lotId && hasNoCost(lot)))) {
    found.push('A gift, transfer or ESOP has no cost recorded.');
  }
  return found;
}

export function buildHoldingsFile(input: HoldingsInput): { readonly file: HoldingsFile; readonly preview: HoldingsPreview; readonly text: string } {
  // Refused as a whole and never skipped quietly: a row that is not the member's means the read was wrong (IV-I1).
  const mine = new Set(input.holdings.filter((holding) => holding.memberId === input.memberId).map((holding) => holding.id));
  const rows = [...input.holdings.map((h) => h.id), ...input.lots.map((l) => l.holdingId), ...input.disposals.map((d) => d.holdingId), ...input.valuations.map((v) => v.holdingId)];
  if (rows.some((id) => !mine.has(id))) throw new Error('A row that is not yours was read, so no file was made.');

  const holdings: FileHolding[] = [];
  const leftOut: { kind: string; reason: string }[] = [];
  const incomplete: { name: string; reason: string }[] = [];
  const noIsin: string[] = [];
  let goldFunds = 0;
  let privateCount = 0;
  let unchecked = 0;

  for (const holding of input.holdings) {
    if (holding.isArchived) continue;

    const { instrument } = holding;
    const lots = input.lots.filter((lot) => lot.holdingId === holding.id);
    const sales = input.disposals.filter((sale) => sale.holdingId === holding.id);
    const asDomain = {
      lots: lots.map((lot) => ({ id: lot.id, instrumentId: holding.id, acquiredOn: lot.acquiredOn, quantity: parseQuantity(lot.quantity), cost: lot.cost })),
      disposals: sales.map((sale) => ({ id: sale.id, instrumentId: holding.id, disposedOn: sale.disposedOn, quantity: parseQuantity(sale.quantity), proceeds: sale.proceeds })),
      stated: holding.stated === null ? null : { units: parseQuantity(holding.stated.quantity), asOf: holding.stated.asOf },
    };
    const matched = matchFifo(asDomain.lots, asDomain.disposals);
    const open = openPosition(matched);
    // The count the app shows as held, worked out as the Holdings screen works it out.
    const held = unitsHeld({
      ...asDomain,
      unstated: matched.open.length > 0 ? open.reduce((sum, entry) => sum + entry.quantity, 0n) : parseQuantity(holding.quantity),
    });

    const kind = kindOf(instrument);
    // Sold down to nothing is in neither list. A retirement or other holding that never had a sale may count no units and still be held.
    if (held <= 0n && (kind !== null || sales.length > 0)) continue;
    if (kind === null) {
      leftOut.push({ kind: instrument.kind, reason: 'Not a market investment' });
      continue;
    }
    const market = instrument.currency === 'INR' ? 'IN' : instrument.currency === 'USD' ? 'US' : null;
    if (market === null) {
      leftOut.push({ kind: instrument.kind, reason: 'Not an Indian or US market holding' });
      continue;
    }

    const history = historyOf(asDomain);
    const why = reasons(lots, sales, matched, history);
    const latest = input.valuations
      .filter((value) => value.holdingId === holding.id && value.amount.currency === instrument.currency)
      .reduce<HoldingsInput['valuations'][number] | null>((best, value) => (best === null || value.date > best.date ? value : best), null);

    holdings.push({
      ref: holding.id,
      kind,
      market,
      isin: instrument.isin,
      amfi_code: null,
      ticker: instrument.symbol,
      exchange: null,
      name: instrument.name,
      currency: instrument.currency,
      quantity: formatQuantity(held),
      latest_value: latest === null ? null : { amount_minor: minor(latest.amount.minor), date: latest.date },
      purchases_complete: why.length === 0,
      incomplete_reason: why.length === 0 ? null : why.join(' '),
      lots: open.map((entry) => {
        const source = lots.find((lot) => lot.id === entry.lotId);
        return {
          date: entry.acquiredOn,
          quantity: formatQuantity(entry.quantity),
          cost_minor: source !== undefined && hasNoCost(source) ? null : minor(entry.cost.minor),
        };
      }),
    });

    if (holding.isPrivate) privateCount += 1;
    if (instrument.kind === 'gold' && kind === 'mutual_fund') goldFunds += 1;
    if (instrument.isin === null) noIsin.push(instrument.name);
    if (why.length > 0) incomplete.push({ name: instrument.name, reason: why.join(' ') });
    else if (history.kind === 'unstated') unchecked += 1;
  }

  const file: HoldingsFile = { format: 'famfinast-holdings', version: 1, exported_at: inIndia(input.now), holdings, left_out: leftOut };
  const count = (kind: FileKind) => holdings.filter((holding) => holding.kind === kind).length;

  return {
    file,
    text: `${JSON.stringify(file, null, 2)}\n`,
    preview: {
      total: holdings.length,
      stock: count('stock'),
      mutualFund: count('mutual_fund'),
      etf: count('etf'),
      goldFunds,
      usCount: holdings.filter((holding) => holding.market === 'US').length,
      privateCount,
      incomplete,
      noIsin,
      unchecked,
    },
  };
}
