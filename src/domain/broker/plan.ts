/**
 * What a broker's file does to the household's records (docs/decisions.md, "Broker files", 23 November 2026; docs/build-plan.md step 7c). Pure: the parsed file and what the household already
 * holds in, a plan out; nothing is read from a database or written to one here, and no hash is made (the repository makes it from `key`).
 *
 *   A holdings statement is a **stated quantity as at its day**, with the broker's average price beside it as a stated figure only. It is never a lot.
 *   A Zerodha tradewise exit is a **lot and a disposal**. The broker's pairing is not stored: the app's own first-in-first-out pairs them, and where it takes a sale from a different
 *   purchase than the broker names, the symbol is refused with a sentence and nothing for it is written.
 *   INDmoney trades are lots and disposals in dollars, fractional units allowed.
 *
 * A buy that is already a lot, on the same day at the same price, is not written twice, and a sale already recorded is not either; so the same file again writes nothing.
 */

import type { IsoDate } from '../../lib/dates.ts';
import { formatQuantity, parseQuantity } from '../../lib/quantity.ts';
import { money } from '../../lib/money.ts';
import { matchFifo, type Disposal as FifoDisposal, type Lot as FifoLot } from '../lots.ts';
import type { BrokerExit, BrokerHolding, BrokerSource, BrokerTrade } from './common.ts';

const BROKER_NAME: Record<BrokerSource, string> = { zerodha: 'Zerodha', indmoney: 'INDmoney' };

/** A purchase the household already has: units are scaled by the quantity scale, cost is minor units. */
export interface ExistingLot {
  readonly id: string;
  readonly acquiredOn: IsoDate;
  readonly quantity: bigint;
  readonly costMinor: bigint;
}

export interface ExistingDisposal {
  readonly id: string;
  readonly disposedOn: IsoDate;
  readonly quantity: bigint;
  readonly proceedsMinor: bigint;
}

/** What the household holds of one instrument, in its currency. */
export interface ExistingPosition {
  readonly lots: readonly ExistingLot[];
  readonly disposals: readonly ExistingDisposal[];
}

export interface PlannedBrokerLot {
  readonly acquiredOn: IsoDate;
  /** A decimal string, never a number. */
  readonly quantity: string;
  readonly costMinor: bigint;
  /** The commission inside `costMinor`, for a preview to say apart; nothing for a tradewise file, which gives none. */
  readonly commissionMinor: bigint;
  /** What the repository hashes to recognise the row again. */
  readonly key: string;
  readonly note: string;
}

export interface PlannedBrokerDisposal {
  readonly disposedOn: IsoDate;
  readonly quantity: string;
  readonly proceedsMinor: bigint;
  /** The commission already taken off `proceedsMinor`. */
  readonly commissionMinor: bigint;
  /** The purchase first in, first out takes this sale from, which is the broker's where it names one (a mismatch refuses the stock); null where the records hold none. */
  readonly matchedPurchase: IsoDate | null;
  readonly key: string;
  readonly note: string;
}

/** A buy or a sale the file has that the household already has, as the file has it, so a preview can list it and say it is not written again. */
export interface RecordedLot {
  readonly acquiredOn: IsoDate;
  readonly quantity: string;
  readonly costMinor: bigint;
  readonly commissionMinor: bigint;
}
export interface RecordedSale {
  readonly disposedOn: IsoDate;
  readonly quantity: string;
  readonly proceedsMinor: bigint;
  readonly commissionMinor: bigint;
}

export interface PlannedPosition {
  readonly source: BrokerSource;
  readonly symbol: string;
  readonly isin: string | null;
  readonly currency: 'INR' | 'USD';
  /** Recorded as an ETF if the import makes the instrument. */
  readonly etf?: boolean;
  readonly lots: readonly PlannedBrokerLot[];
  readonly disposals: readonly PlannedBrokerDisposal[];
  /** Rows the file has that the household already has, and so are not written again. */
  readonly alreadyRecorded: { readonly lots: number; readonly disposals: number };
  /** Those rows, listed. */
  readonly alreadyLots: readonly RecordedLot[];
  readonly alreadySales: readonly RecordedSale[];
}

/**
 * Why a symbol is refused: nothing for it is written. Kept as facts and not as a sentence, because a preview says what will happen and a result what did (`words.ts` says each).
 */
export type Refusal =
  | {
      readonly kind: 'pairing';
      readonly symbol: string;
      readonly broker: string;
      readonly quantity: string;
      readonly soldOn: IsoDate;
      /** The purchase the broker says the sale came from, and the one first in, first out takes it from. */
      readonly entryDate: IsoDate;
      readonly fifoDate: IsoDate;
    }
  | { readonly kind: 'no_date'; readonly symbol: string };

/** What is written with a note to check, as facts: a sale the records cannot cover, a purchase from before the rule for it is worked out. */
export type PlanNote =
  | { readonly kind: 'no_purchase'; readonly symbol: string; readonly quantity: string; readonly soldOn: IsoDate }
  | { readonly kind: 'before_2018'; readonly symbol: string; readonly boughtOn: IsoDate };

/** A purchase dated before this day is flagged: the rule for the tax on its sale (the grandfathered cost) is not worked out yet. */
export const GRANDFATHERING_DAY: IsoDate = '2018-02-01' as IsoDate;

export interface PositionsPlan {
  readonly positions: readonly PlannedPosition[];
  readonly refusals: readonly Refusal[];
  readonly notes: readonly PlanNote[];
}

interface Buy {
  readonly date: IsoDate;
  readonly quantity: bigint;
  readonly costMinor: bigint;
  /** What of `costMinor` is commission; absent where the file gives none. */
  readonly commissionMinor?: bigint;
}
interface Sell {
  readonly date: IsoDate;
  readonly quantity: bigint;
  readonly proceedsMinor: bigint;
  readonly commissionMinor?: bigint;
  /** The purchase the broker says it came from; absent where the broker does not say. */
  readonly entryDate?: IsoDate;
}
interface Row {
  readonly source: BrokerSource;
  readonly symbol: string;
  readonly isin: string | null;
  readonly currency: 'INR' | 'USD';
  readonly buy: Buy | null;
  readonly sell: Sell | null;
}

const keyOf = (row: { readonly isin: string | null; readonly symbol: string }): string => row.isin ?? row.symbol;

/**
 * How an instrument is found among what the household holds: its ISIN, and where it has none its symbol **within its currency**, so a US ticker never meets an Indian one of the same
 * letters (IV-I13). A row's hash is still made from `keyOf`, which names the broker already, so a file imported before is still recognised.
 */
export const instrumentKey = (row: { readonly isin: string | null; readonly symbol: string; readonly currency: 'INR' | 'USD' }): string =>
  row.isin ?? (row.currency === 'USD' ? `USD ${row.symbol}` : row.symbol);

/** Whether two cost figures are of the same unit price, allowing the paisa each was rounded to: the cross products differ by at most half the two quantities. */
function samePrice(costA: bigint, quantityA: bigint, costB: bigint, quantityB: bigint): boolean {
  const gap = costA * quantityB - costB * quantityA;
  return (gap < 0n ? -gap : gap) <= (quantityA + quantityB) / 2n + 1n;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The INDmoney purchases the records already have. First each recorded lot takes one purchase of its own day, price and size, over the whole file, so the order of the rows decides nothing.
 * A lot left over may be several purchases an earlier import merged: it takes them only where some of those still unmatched make up its units **exactly**. A smaller purchase that does not is a
 * purchase of its own and is written.
 */
function alreadyIn(buys: readonly Buy[], lots: readonly ExistingLot[]): ReadonlySet<Buy> {
  const found = new Set<Buy>();
  const taken = new Set<string>();
  const alike = (lot: ExistingLot, buy: Buy): boolean => !found.has(buy) && lot.acquiredOn === buy.date && samePrice(lot.costMinor, lot.quantity, buy.costMinor, buy.quantity);
  for (const buy of buys) {
    const lot = lots.find((each) => !taken.has(each.id) && each.quantity === buy.quantity && alike(each, buy));
    if (lot === undefined) continue;
    taken.add(lot.id);
    found.add(buy);
  }
  const making = (from: readonly Buy[], units: bigint): Buy[] | null => {
    if (units === 0n) return [];
    const [head, ...rest] = from;
    if (head === undefined) return null;
    const withHead = head.quantity <= units ? making(rest, units - head.quantity) : null;
    return withHead === null ? making(rest, units) : [head, ...withHead];
  };
  for (const lot of lots) {
    if (taken.has(lot.id)) continue;
    for (const buy of making(buys.filter((each) => alike(lot, each)), lot.quantity) ?? []) found.add(buy);
  }
  return found;
}

function planPosition(rows: readonly Row[], existing: ExistingPosition | undefined): { readonly position?: PlannedPosition; readonly refusal?: Refusal; readonly notes: PlanNote[] } {
  const first = rows[0] as Row;
  const broker = BROKER_NAME[first.source];
  const notes: PlanNote[] = [];
  const prior = existing ?? { lots: [], disposals: [] };

  // Purchases: one already held is not written again, else it is a new lot. INDmoney's are one lot for each purchase (IV-I9, `alreadyIn`). Zerodha's, whose file lists a pair for each
  // part of a purchase sold, are covered by a lot of the same day and price with units to spare, and merged with another of the same day and price.
  const room = new Map(prior.lots.map((lot) => [lot.id, lot.quantity] as const));
  const created: { date: IsoDate; quantity: bigint; costMinor: bigint; commissionMinor: bigint; key: string }[] = [];
  const onePerPurchase = first.source === 'indmoney';
  // Two rows alike in everything are two purchases, or two sales: the second and later take a number, counted over the whole file, so each keeps its key when the file is read again.
  const counts = new Map<string, number>();
  const numbered = (key: string): string => {
    const at = (counts.get(key) ?? 0) + 1;
    counts.set(key, at);
    return at === 1 ? key : `${key}|${String(at)}`;
  };
  const alreadyLots: RecordedLot[] = [];
  const alreadySales: RecordedSale[] = [];
  let lotsAlready = 0;
  const buys = rows.flatMap((row) => (row.buy === null ? [] : [row.buy])).sort((a, b) => compare(a.date, b.date));
  const merged = onePerPurchase ? alreadyIn(buys, prior.lots) : null;
  for (const buy of buys) {
    const twin = onePerPurchase ? numbered(`broker|${first.source}|${keyOf(first)}|lot|${buy.date}|${buy.quantity.toString()}|${buy.costMinor.toString()}`) : '';
    const covering = merged === null ? prior.lots.find((lot) => lot.acquiredOn === buy.date && (room.get(lot.id) ?? 0n) >= buy.quantity && samePrice(lot.costMinor, lot.quantity, buy.costMinor, buy.quantity)) : undefined;
    if (covering !== undefined || merged?.has(buy) === true) {
      if (covering !== undefined) room.set(covering.id, (room.get(covering.id) ?? 0n) - buy.quantity);
      lotsAlready += 1;
      alreadyLots.push({ acquiredOn: buy.date, quantity: formatQuantity(buy.quantity), costMinor: buy.costMinor, commissionMinor: buy.commissionMinor ?? 0n });
      continue;
    }
    const same = onePerPurchase ? undefined : created.find((lot) => lot.date === buy.date && samePrice(lot.costMinor, lot.quantity, buy.costMinor, buy.quantity));
    if (same === undefined) created.push({ date: buy.date, quantity: buy.quantity, costMinor: buy.costMinor, commissionMinor: buy.commissionMinor ?? 0n, key: twin });
    else {
      same.quantity += buy.quantity;
      same.costMinor += buy.costMinor;
      same.commissionMinor += buy.commissionMinor ?? 0n;
    }
  }

  // Sales: one already recorded on the same day for the same units and proceeds is not written again.
  const used = new Set<string>();
  const newSales: (Sell & { readonly key: string })[] = [];
  let salesAlready = 0;
  const sells = rows.flatMap((row) => (row.sell === null ? [] : [row.sell])).sort((a, b) => compare(a.date, b.date) || compare(a.entryDate ?? '', b.entryDate ?? ''));
  for (const sell of sells) {
    const key = numbered(`broker|${first.source}|${keyOf(first)}|sale|${sell.date}|${sell.entryDate ?? ''}|${sell.quantity.toString()}|${sell.proceedsMinor.toString()}`);
    const recorded = prior.disposals.find((each) => !used.has(each.id) && each.disposedOn === sell.date && each.quantity === sell.quantity && (each.proceedsMinor - sell.proceedsMinor <= 1n && sell.proceedsMinor - each.proceedsMinor <= 1n));
    if (recorded !== undefined) {
      used.add(recorded.id);
      salesAlready += 1;
      alreadySales.push({ disposedOn: sell.date, quantity: formatQuantity(sell.quantity), proceedsMinor: sell.proceedsMinor, commissionMinor: sell.commissionMinor ?? 0n });
    } else newSales.push({ ...sell, key });
  }

  // First in, first out over what is held and what would be written, as the app will pair them.
  const instrumentId = 'position';
  const lots: FifoLot[] = [
    ...prior.lots.map((lot) => ({ id: lot.id, instrumentId, acquiredOn: lot.acquiredOn, quantity: lot.quantity, cost: money(lot.costMinor, first.currency) })),
    ...created.map((lot, at) => ({ id: `new-lot-${String(at).padStart(4, '0')}`, instrumentId, acquiredOn: lot.date, quantity: lot.quantity, cost: money(lot.costMinor, first.currency) })),
  ];
  const saleId = (sale: Sell, at: number): string => `new-sale-${sale.date}-${sale.entryDate ?? ''}-${String(at).padStart(4, '0')}`;
  const disposals: FifoDisposal[] = [
    ...prior.disposals.map((sale) => ({ id: sale.id, instrumentId, disposedOn: sale.disposedOn, quantity: sale.quantity, proceeds: money(sale.proceedsMinor, first.currency) })),
    ...newSales.map((sale, at) => ({ id: saleId(sale, at), instrumentId, disposedOn: sale.date, quantity: sale.quantity, proceeds: money(sale.proceedsMinor, first.currency) })),
  ];
  const result = matchFifo(lots, disposals);

  for (const [at, sale] of newSales.entries()) {
    const id = saleId(sale, at);
    if (sale.entryDate !== undefined) {
      const wrong = result.parcels.find((parcel) => parcel.disposalId === id && parcel.acquiredOn !== sale.entryDate);
      if (wrong !== undefined) {
        return {
          refusal: { kind: 'pairing', symbol: first.symbol, broker: BROKER_NAME[first.source], quantity: formatQuantity(sale.quantity), soldOn: sale.date, entryDate: sale.entryDate, fifoDate: wrong.acquiredOn },
          notes,
        };
      }
    }
    const short = result.shortfalls.find((each) => each.disposalId === id);
    if (short !== undefined) notes.push({ kind: 'no_purchase', symbol: first.symbol, quantity: formatQuantity(short.quantity), soldOn: sale.date });
  }

  const earliest = created.map((lot) => lot.date).sort(compare)[0];
  if (earliest !== undefined && earliest < GRANDFATHERING_DAY) notes.push({ kind: 'before_2018', symbol: first.symbol, boughtOn: earliest });

  const noun = first.source === 'zerodha' ? 'tradewise exits' : 'trades';
  const position: PlannedPosition = {
    source: first.source,
    symbol: first.symbol,
    isin: first.isin,
    currency: first.currency,
    lots: created.map((lot) => ({
      acquiredOn: lot.date,
      quantity: formatQuantity(lot.quantity),
      costMinor: lot.costMinor,
      commissionMinor: lot.commissionMinor,
      key: onePerPurchase ? lot.key : `broker|${first.source}|${keyOf(first)}|lot|${lot.date}|${lot.quantity.toString()}|${lot.costMinor.toString()}`,
      note: `${broker} ${noun}`,
    })),
    disposals: newSales.map((sale, at) => ({
      disposedOn: sale.date,
      quantity: formatQuantity(sale.quantity),
      proceedsMinor: sale.proceedsMinor,
      commissionMinor: sale.commissionMinor ?? 0n,
      matchedPurchase: result.parcels.find((parcel) => parcel.disposalId === saleId(sale, at))?.acquiredOn ?? null,
      key: sale.key,
      note: sale.entryDate === undefined ? `${broker} ${noun}` : `${broker} ${noun}, bought ${sale.entryDate}`,
    })),
    alreadyRecorded: { lots: lotsAlready, disposals: salesAlready },
    alreadyLots,
    alreadySales,
  };
  return { position, notes };
}

function planRows(rows: readonly Row[], existing: ReadonlyMap<string, ExistingPosition>): PositionsPlan {
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(instrumentKey(row), [...(groups.get(instrumentKey(row)) ?? []), row]);
  const positions: PlannedPosition[] = [];
  const refusals: Refusal[] = [];
  const notes: PlanNote[] = [];
  for (const [key, group] of groups) {
    const planned = planPosition(group, existing.get(key));
    if (planned.refusal !== undefined) refusals.push(planned.refusal);
    else if (planned.position !== undefined) {
      // A refused stock writes nothing, so it carries no note to check.
      notes.push(...planned.notes);
      positions.push(planned.position);
    }
  }
  return { positions, refusals, notes };
}

/** A Zerodha tradewise exit file: each row a buy and a sale. */
export function planExits(input: { readonly exits: readonly BrokerExit[]; readonly existing: ReadonlyMap<string, ExistingPosition> }): PositionsPlan {
  return planRows(
    input.exits.map((exit) => {
      const quantity = parseQuantity(exit.quantity);
      return {
        source: exit.source,
        symbol: exit.symbol,
        isin: exit.isin,
        currency: exit.currency,
        buy: { date: exit.entryDate, quantity, costMinor: exit.buyValueMinor },
        sell: { date: exit.exitDate, quantity, proceedsMinor: exit.sellValueMinor, entryDate: exit.entryDate },
      };
    }),
    input.existing,
  );
}

/**
 * An INDmoney trades file: a buy is a lot costing its amount and commission, a sell a disposal fetching its amount less commission. The broker names no pairing, so none is checked; a sale the
 * records cannot cover is said, and written, since the matcher never gives a sale a cost of nothing.
 */
export function planTrades(input: { readonly trades: readonly BrokerTrade[]; readonly existing: ReadonlyMap<string, ExistingPosition> }): PositionsPlan {
  return planRows(
    input.trades.map((trade) => {
      const quantity = parseQuantity(trade.quantity);
      return {
        source: trade.source,
        symbol: trade.symbol,
        isin: null,
        currency: trade.currency,
        buy: trade.side === 'buy' ? { date: trade.date, quantity, costMinor: trade.amountMinor + trade.commissionMinor, commissionMinor: trade.commissionMinor } : null,
        sell: trade.side === 'sell' ? { date: trade.date, quantity, proceedsMinor: trade.amountMinor - trade.commissionMinor, commissionMinor: trade.commissionMinor } : null,
      };
    }),
    input.existing,
  );
}

/** What a holdings statement states of a position: its quantity as at a day, and the broker's average price beside it. Never a lot, and never cost. */
export interface StatedPosition {
  readonly source: BrokerSource;
  readonly symbol: string;
  readonly isin: string | null;
  readonly name: string | null;
  readonly instrument: BrokerHolding['instrument'];
  readonly currency: 'INR' | 'USD';
  readonly quantity: string;
  readonly asOf: IsoDate;
  readonly averagePrice: string | null;
  /** Recorded as an ETF if the import makes the instrument. */
  readonly etf?: boolean;
  /** What the file said, where the count was rounded. */
  readonly fileQuantity?: string;
}

export function planHoldings(holdings: readonly BrokerHolding[]): { readonly stated: readonly StatedPosition[]; readonly refusals: readonly Refusal[] } {
  const stated: StatedPosition[] = [];
  const refusals: Refusal[] = [];
  for (const each of holdings) {
    if (each.asOf === null) {
      refusals.push({ kind: 'no_date', symbol: each.symbol });
      continue;
    }
    stated.push({ source: each.source, symbol: each.symbol, isin: each.isin, name: each.name, instrument: each.instrument, currency: each.currency, quantity: each.quantity, asOf: each.asOf, averagePrice: each.averagePrice, ...(each.etf === true ? { etf: true } : {}), ...(each.fileQuantity === undefined ? {} : { fileQuantity: each.fileQuantity }) });
  }
  return { stated, refusals };
}
