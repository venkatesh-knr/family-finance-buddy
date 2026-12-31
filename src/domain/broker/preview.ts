/**
 * What the broker import's preview says (docs/decisions.md, "Broker files", 23 November 2026, and "The broker import boards", 28 November 2026). Pure: the parsed and planned file and what the
 * household already has in, sentences and counts out. Nothing is read from a database, and no date is taken from a clock.
 *
 *   A holdings statement states a quantity as at its day. Against what the holding already states it is **new**, **replaces** an earlier figure, is **already in** (the same figure for the same
 *   day), or is **older** than a figure already stated; the last two are not written, and say why in a word.
 *
 *   **Wording follows the moment.** A preview says what *will* happen and a result what *did*: the same refusal reads *Nothing for INFY will be written* before the import and *was written* after.
 *
 *   The broker's average price is said **in words and never as a figure that counts**: not cost, not gain, not return.
 */

import { formatIsoDate, type IsoDate } from '../../lib/dates.ts';
import { formatMoney, money } from '../../lib/money.ts';
import { formatQuantity, formatQuantityGrouped, parseQuantity } from '../../lib/quantity.ts';
import type { BrokerSource } from './common.ts';
import { instrumentKey, type ExistingPosition, type PlanNote, type PlannedPosition, type PositionsPlan, type Refusal, type StatedPosition } from './plan.ts';

export const TAX_SUMMARY_SENTENCE = 'This is a tax summary. The app works out tax from your trades, so import the tradewise or trades file instead.';

/** Why a chosen file is left out: it is a tax summary, it is not a file the app knows, or it is one that did not read. */
export type FileRefusal = { readonly kind: 'tax_workbook' } | { readonly kind: 'unknown' } | { readonly kind: 'unreadable'; readonly why: string };

export function fileRefusalSentence(refusal: FileRefusal): string {
  switch (refusal.kind) {
    case 'tax_workbook':
      return TAX_SUMMARY_SENTENCE;
    case 'unknown':
      return 'This is not a file I can read: it has none of the columns a Zerodha or INDmoney file has. For a bank or card statement, use Import a statement on Money.';
    case 'unreadable':
      return `This is not a file I can read: ${refusal.why}`;
  }
}

// ── what a holding already has ──────────────────────────────────────────────────────────────────

/** The quantity a holding already states, and the day. */
export interface StatedOnRecord {
  /** A decimal string, as the database gives it. */
  readonly quantity: string;
  readonly asOf: IsoDate;
}

/** What the household already has of one instrument for the member whose file it is: its lots and sales, its name, and the quantity it states. */
export interface HeldRecord extends ExistingPosition {
  readonly name: string | null;
  readonly stated: StatedOnRecord | null;
  /** The recorded instrument's kind, so a file that says otherwise can be said to. */
  readonly kind?: string;
}

export type StatedOutcome = 'new' | 'replaces' | 'already_in' | 'older' | 'differs';

/** Whether a statement's figure is written: only a quantity that is new, or that replaces an earlier day's. */
export const writesStated = (outcome: StatedOutcome): boolean => outcome === 'new' || outcome === 'replaces';

/**
 * A later day supersedes and an earlier one does not (build-plan step 2). The same day with the same figure is already in; the same day with another figure keeps the first, since the day's
 * figure is not revised by a second file (the writer updates only where the date is later).
 */
export function classifyStated(stated: StatedPosition, onRecord: StatedOnRecord | null): StatedOutcome {
  if (onRecord === null) return 'new';
  if (onRecord.asOf < stated.asOf) return 'replaces';
  if (onRecord.asOf > stated.asOf) return 'older';
  return parseQuantity(onRecord.quantity) === parseQuantity(stated.quantity) ? 'already_in' : 'differs';
}

export interface StatedLine {
  readonly stated: StatedPosition;
  readonly outcome: StatedOutcome;
  readonly onRecord: StatedOnRecord | null;
  /** How much of the quantity the purchases on record cover (lots less sales); null where the household has nothing of it. */
  readonly coveredQuantity: string | null;
  /** True where `onRecord` is the figure another file of this same import states, and not one the household already has. */
  readonly within?: boolean;
}

export function previewStated(stated: readonly StatedPosition[], held: ReadonlyMap<string, HeldRecord>): StatedLine[] {
  return stated.map((each) => {
    const record = held.get(instrumentKey(each));
    const onRecord = record?.stated ?? null;
    let covered: bigint | null = null;
    if (record !== undefined) {
      const bought = record.lots.reduce((total, lot) => total + lot.quantity, 0n);
      const sold = record.disposals.reduce((total, sale) => total + sale.quantity, 0n);
      covered = bought > sold ? bought - sold : 0n;
    }
    return { stated: each, outcome: classifyStated(each, onRecord), onRecord, coveredQuantity: covered === null ? null : formatQuantity(covered) };
  });
}

// ── words ───────────────────────────────────────────────────────────────────────────────────────

const BROKER: Record<BrokerSource, string> = { zerodha: 'Zerodha', indmoney: 'INDmoney' };

const SHORT_DATE = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const shortDate = (day: IsoDate): string => SHORT_DATE.format(new Date(`${day}T00:00:00Z`));

const quantityText = (decimal: string): string => formatQuantityGrouped(parseQuantity(decimal));
const unitsOf = (stated: StatedPosition): string => (stated.instrument === 'mutual_fund' ? 'units' : 'shares');

/** What a stated line says, a sentence each: what it states, and why it is or is not written. */
export function statedWords(line: StatedLine): string[] {
  const { fileQuantity } = line.stated;
  const rounded = fileQuantity === undefined ? [] : [`The file says ${fileQuantity}; kept to 8 places.`];
  return [...outcomeWords(line), ...rounded];
}

function outcomeWords(line: StatedLine): string[] {
  const { stated, onRecord } = line;
  const units = unitsOf(stated);
  const states = `States ${quantityText(stated.quantity)} ${units} held on ${formatIsoDate(stated.asOf)}.`;
  switch (line.outcome) {
    case 'new':
      return [states];
    case 'replaces':
      return [states, `Replaces the ${quantityText(onRecord?.quantity ?? '0')} stated on ${shortDate(onRecord?.asOf ?? stated.asOf)}, an earlier statement.`];
    case 'already_in':
      if (line.within === true) return ['The same figure is in another file chosen with this one. Not written again.'];
      return [`${quantityText(stated.quantity)} ${units} on ${shortDate(stated.asOf)} is already stated. Not written again.`];
    case 'older':
      if (line.within === true) {
        return [`Another file chosen with this one states ${quantityText(onRecord?.quantity ?? '0')} ${units} on ${shortDate(onRecord?.asOf ?? stated.asOf)}, which is later. This ${shortDate(stated.asOf)} figure is older, so it is not written.`];
      }
      return [`You already have ${quantityText(onRecord?.quantity ?? '0')} ${units} stated on ${shortDate(onRecord?.asOf ?? stated.asOf)}, which is later. This ${shortDate(stated.asOf)} figure is older, so it is not written.`];
    case 'differs':
      if (line.within === true) {
        return [`Another file chosen with this one states ${quantityText(onRecord?.quantity ?? '0')} ${units} for ${shortDate(stated.asOf)}. A second figure for the same day is not written, so that one stands.`];
      }
      return [`You already have ${quantityText(onRecord?.quantity ?? '0')} ${units} stated on ${shortDate(stated.asOf)}. A second figure for the same day is not written, so that one stands.`];
  }
}

/** A price as a person reads it: grouped as the currency is, at least two places and as many as the broker gave. */
function priceText(decimal: string, currency: string): string {
  const [whole = '0', fraction = ''] = decimal.split('.');
  const grouped = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US').format(BigInt(whole));
  const sign = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
  return `${sign}${grouped}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
}

/**
 * The broker's average price, as a stated figure in words. It is never cost, gain, return or tax. A holding records the price and its day but not which broker stated it, so there it is *the
 * broker's*; a preview knows the file, so it says *Zerodha's* or *INDmoney's*.
 */
export function averagePriceSentence(input: { readonly price: string; readonly currency: string; readonly asOf: IsoDate; readonly broker: BrokerSource | null }): string {
  const whose = input.broker === null ? 'The broker’s' : `${BROKER[input.broker]}’s`;
  return `${whose} average price ${priceText(input.price, input.currency)} on ${shortDate(input.asOf)}, as the broker states it.`;
}

/** The broker's average price in a preview, or null where the file gives none. */
export function averagePriceWords(stated: StatedPosition): string | null {
  if (stated.averagePrice === null) return null;
  return averagePriceSentence({ price: stated.averagePrice, currency: stated.currency, asOf: stated.asOf, broker: stated.source });
}

/** Where purchases on record cover only part of a stated quantity, a neutral note that cost and return read for that part. Only for a figure that is written. */
export function coverageNote(line: StatedLine): string | null {
  if (!writesStated(line.outcome) || line.coveredQuantity === null) return null;
  const covered = parseQuantity(line.coveredQuantity);
  if (covered === 0n || covered >= parseQuantity(line.stated.quantity)) return null;
  const part = quantityText(line.coveredQuantity);
  return `Purchases on record cover ${part} of the ${quantityText(line.stated.quantity)}. Its cost and return read for those ${part} until the rest are added.`;
}

/** The moment a sentence is said at: before the import (what will happen) or after it (what did). */
export type Moment = 'will' | 'did';

export function refusalSentence(refusal: Refusal, moment: Moment): string {
  if (refusal.kind === 'no_date') {
    return `${refusal.symbol}: the file does not say what day this holding was true, and a quantity with no date would age into a wrong figure, so it ${moment === 'will' ? 'will not be' : 'was not'} used.`;
  }
  return (
    `${refusal.symbol}: ${refusal.broker} says the ${quantityText(refusal.quantity)} sold on ${formatIsoDate(refusal.soldOn)} came from the purchase of ${formatIsoDate(refusal.entryDate)}, ` +
    `but first in, first out against what you already hold takes it from ${formatIsoDate(refusal.fifoDate)}. Nothing for ${refusal.symbol} ${moment === 'will' ? 'will be' : 'was'} written.`
  );
}

/** A row written with a note to check. In a preview the note sits under its stock, which is named already; in a result it stands alone, so it names the stock. */
export function noteSentence(note: PlanNote, moment: Moment): string {
  if (note.kind === 'no_purchase') {
    return `${note.symbol}: ${quantityText(note.quantity)} sold on ${formatIsoDate(note.soldOn)} has no purchase on record to come from, so its gain cannot be worked out until the purchase is added.`;
  }
  const bought = `bought before ${formatIsoDate(GRANDFATHERING)}`;
  return moment === 'will'
    ? `${bought}. The tax rule for shares bought before then is not worked out yet, so this sale’s tax is left out until it is.`
    : `${note.symbol}, ${bought}: its sale’s tax is left out until that rule is worked out.`;
}

const GRANDFATHERING = '2018-02-01' as IsoDate;

// ── a stock's rows ────────────────────────────────────────────────────────────────────────────

/** One purchase or sale of a stock in the preview: whether it is written or already in, what it says, and what is worth saying under it. */
export interface StockRow {
  readonly tag: 'writes' | 'already';
  readonly text: string;
  readonly detail: string | null;
}

const cash = (minor: bigint, currency: 'INR' | 'USD'): string => formatMoney(money(minor, currency), { alwaysShowMinorUnits: true });

interface Listed {
  readonly on: IsoDate;
  readonly side: 'buy' | 'sell';
  readonly already: boolean;
  readonly quantity: string;
  readonly amountMinor: bigint;
  readonly commissionMinor: bigint;
  readonly matchedPurchase: IsoDate | null;
}

/**
 * A stock's purchases and sales as the preview lists them: each sale straight after the purchase first in, first out takes it from, the purchases no sale comes from last, and every row
 * saying whether it is written or already in. A trade's commission is said apart: *plus* on a buy, *less* on a sale.
 */
export function stockRows(position: PlannedPosition): StockRow[] {
  const currency = position.currency;
  const buys: Listed[] = [
    ...position.lots.map((lot) => ({ on: lot.acquiredOn, side: 'buy' as const, already: false, quantity: lot.quantity, amountMinor: lot.costMinor, commissionMinor: lot.commissionMinor, matchedPurchase: null })),
    ...position.alreadyLots.map((lot) => ({ on: lot.acquiredOn, side: 'buy' as const, already: true, quantity: lot.quantity, amountMinor: lot.costMinor, commissionMinor: lot.commissionMinor, matchedPurchase: null })),
  ].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  const sells: Listed[] = [
    ...position.disposals.map((sale) => ({ on: sale.disposedOn, side: 'sell' as const, already: false, quantity: sale.quantity, amountMinor: sale.proceedsMinor, commissionMinor: sale.commissionMinor, matchedPurchase: sale.matchedPurchase })),
    ...position.alreadySales.map((sale) => ({ on: sale.disposedOn, side: 'sell' as const, already: true, quantity: sale.quantity, amountMinor: sale.proceedsMinor, commissionMinor: sale.commissionMinor, matchedPurchase: null })),
  ].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));

  const ordered: Listed[] = [];
  const used = new Set<Listed>();
  for (const sale of sells) {
    const from = sale.matchedPurchase === null ? undefined : buys.find((buy) => !used.has(buy) && buy.on === sale.matchedPurchase);
    if (from !== undefined) {
      used.add(from);
      ordered.push(from);
    }
    ordered.push(sale);
  }
  ordered.push(...buys.filter((buy) => !used.has(buy)));

  // A second purchase of one day is said, or two rows alike would read as one counted twice. Only where each purchase is its own lot, which is INDmoney's.
  const later = new Map<Listed, string>();
  if (position.source === 'indmoney') {
    const days = new Set<IsoDate>();
    const again = new Set<IsoDate>();
    for (const buy of buys) {
      if (days.has(buy.on)) {
        later.set(buy, again.has(buy.on) ? 'Another purchase that day' : 'A second purchase that day');
        again.add(buy.on);
      }
      days.add(buy.on);
    }
  }

  return ordered.map((row) => {
    const bought = row.side === 'buy';
    const text = `${bought ? 'Bought' : 'Sold'} ${quantityText(row.quantity)} on ${formatIsoDate(row.on)} for ${cash(row.amountMinor, currency)}`;
    const parts: string[] = [];
    if (row.already) parts.push('Already in. Not written again.');
    else {
      if (row.commissionMinor > 0n) {
        // The cost includes the commission and the proceeds have it taken off: say the amount as the broker did, with the commission beside it.
        const amount = bought ? row.amountMinor - row.commissionMinor : row.amountMinor + row.commissionMinor;
        parts.push(`${cash(amount, currency)}, ${bought ? 'plus' : 'less'} ${cash(row.commissionMinor, currency)} commission`);
      }
      if (!bought && row.matchedPurchase !== null) {
        parts.push(`First in, first out takes this sale from the purchase of ${formatIsoDate(row.matchedPurchase)}${position.source === 'zerodha' ? ', as Zerodha says' : ''}.`);
      }
    }
    // The commission and the pairing are two sentences under one row; a lone commission has no full stop, as the board draws it.
    const second = later.get(row);
    if (second !== undefined) parts.push(second);
    // Sentences are joined with a full stop between them; the last keeps whatever it ends with.
    const detail = parts.length === 0 ? null : parts.map((part, at) => (at < parts.length - 1 ? part.replace(/\.$/, '') : part)).join('. ');
    return { tag: row.already ? ('already' as const) : ('writes' as const), text, detail };
  });
}

/** The count at the head of a stock: *2 purchases · 2 sales*, *1 sale · 1 already in*, and *check* where a note is to be checked. */
export function stockHeading(position: PlannedPosition, checked: boolean): string {
  const already = position.alreadyRecorded.lots + position.alreadyRecorded.disposals;
  return [
    position.etf === true ? 'ETF' : '',
    position.lots.length > 0 ? plural(position.lots.length, 'purchase', 'purchases') : '',
    position.disposals.length > 0 ? plural(position.disposals.length, 'sale', 'sales') : '',
    already > 0 ? `${String(already)} already in` : '',
    checked ? 'check' : '',
  ]
    .filter((part) => part !== '')
    .join(' · ');
}

// ── counts and the sentences that say them ──────────────────────────────────────────────────────

export interface Counts {
  /** Lots to be written, and sales. */
  readonly purchases: number;
  readonly sales: number;
  /** Stated quantities to be written (new, or replacing), and how many a statement had in all. */
  readonly stated: number;
  readonly statedInFile: number;
  /** Rows not written because the household has them: a buy or a sale already recorded, a quantity already stated for that day. */
  readonly alreadyIn: number;
  /** Stated quantities not written because a later figure is already stated. */
  readonly older: number;
  /** Stocks refused whole. */
  readonly refused: number;
  /** Stocks written with a note to check, by symbol. */
  readonly checked: readonly string[];
}

/** What a set of files does, counted: the plans of the trade files, the stated lines of the holdings files, and what was refused on the way. */
export function countFiles(parts: { readonly plans: readonly PositionsPlan[]; readonly lines: readonly StatedLine[]; readonly refusals?: readonly Refusal[] }): Counts {
  const positions = parts.plans.flatMap((plan) => plan.positions);
  const lines = parts.lines;
  const checked = [...new Set(parts.plans.flatMap((plan) => plan.notes).map((note) => note.symbol))];
  return {
    purchases: positions.reduce((total, position) => total + position.lots.length, 0),
    sales: positions.reduce((total, position) => total + position.disposals.length, 0),
    stated: lines.filter((line) => writesStated(line.outcome)).length,
    statedInFile: lines.length,
    // A second figure for a day that already has one is "already in" in the count: that day is stated, and its row says which figure stands.
    alreadyIn:
      positions.reduce((total, position) => total + position.alreadyRecorded.lots + position.alreadyRecorded.disposals, 0) + lines.filter((line) => line.outcome === 'already_in' || line.outcome === 'differs').length,
    older: lines.filter((line) => line.outcome === 'older').length,
    refused: parts.plans.reduce((total, plan) => total + plan.refusals.length, 0) + (parts.refusals?.length ?? 0),
    checked,
  };
}

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;
const isAre = (n: number): string => (n === 1 ? 'is' : 'are');
const oxford = (parts: readonly string[]): string => (parts.length <= 1 ? (parts[0] ?? '') : parts.length === 2 ? `${parts[0] ?? ''}, and ${parts[1] ?? ''}` : `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1] ?? ''}`);
const NUMBER_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const quantitiesText = (n: number): string => plural(n, 'quantity', 'quantities');
const refusedText = (n: number): string => `${plural(n, 'stock', 'stocks')} ${isAre(n)} refused`;
const writesText = (counts: Counts): string => [counts.purchases > 0 ? plural(counts.purchases, 'purchase', 'purchases') : '', counts.sales > 0 ? plural(counts.sales, 'sale', 'sales') : ''].filter((part) => part !== '').join(' and ');

/** Why rows are not written, in one clause: *1 is already in and 1 is older than what you have, so those are not written.* `join` is what stands between the two reasons. */
function notWrittenClause(counts: Counts, join: string): string | null {
  const { alreadyIn, older } = counts;
  const total = alreadyIn + older;
  if (total === 0) return null;
  const reasons = [alreadyIn > 0 ? `${String(alreadyIn)} ${isAre(alreadyIn)} already in` : '', older > 0 ? `${String(older)} ${isAre(older)} older than what you have` : ''].filter((reason) => reason !== '');
  const consequence = alreadyIn === 1 && older === 1 ? 'so neither is written' : total === 1 ? 'so it is not written' : 'so those are not written';
  return `${reasons.join(join)}, ${consequence}.`;
}

/**
 * The sentence at the foot of a preview, for one file or several chosen together. A statement of holdings says how many quantities it states and why some are not written; any other says what
 * it writes, what it leaves because the household has it, and which stocks it refuses.
 */
export function fileSummary(counts: Counts, files: number): string {
  const one = files === 1;
  const subject = one ? 'This file' : `These ${NUMBER_WORD[files] ?? String(files)} files`;
  const refused = counts.refused > 0 ? ` ${refusedText(counts.refused)}.` : '';
  const wrote = counts.purchases > 0 || counts.sales > 0;

  if (!wrote && counts.statedInFile > 0) {
    const clause = notWrittenClause(counts, ', and ');
    return `${subject} ${one ? 'states' : 'state'} ${quantitiesText(counts.statedInFile)}.${clause === null ? '' : ` ${clause}`}${refused}`;
  }

  if (!wrote && counts.stated === 0) {
    const left = counts.alreadyIn > 0 ? `: ${String(counts.alreadyIn)} ${isAre(counts.alreadyIn)} already in` : '';
    return `${subject} ${one ? 'writes' : 'write'} nothing${left}.${refused}`;
  }

  const pieces = [
    wrote ? `${one ? 'writes' : 'write'} ${writesText(counts)}` : '',
    counts.stated > 0 ? `${one ? 'states' : 'state'} ${quantitiesText(counts.stated)}` : '',
    counts.alreadyIn > 0 ? `${one ? 'leaves' : 'leave'} ${String(counts.alreadyIn)} already in` : '',
  ].filter((piece) => piece !== '');
  const older = counts.older > 0 ? ` ${String(counts.older)} ${isAre(counts.older)} older than what you have, so ${counts.older === 1 ? 'it is' : 'those are'} not written.` : '';
  return `${subject} ${oxford(pieces)}.${older}${refused}`;
}

/** The summary above Import: what it writes, what it does not and why, what it refuses, and what to check. */
export function confirmSentences(counts: Counts): string[] {
  const wrote = counts.purchases > 0 || counts.sales > 0;
  const does = [wrote ? `writes ${writesText(counts)}` : '', counts.stated > 0 ? `states ${quantitiesText(counts.stated)}` : ''].filter((part) => part !== '');
  const clause = notWrittenClause(counts, ' and ');
  const refused = counts.refused > 0 ? ` ${refusedText(counts.refused)}, and nothing is written for ${counts.refused === 1 ? 'it' : 'them'}.` : '';
  const head = does.length === 0 ? `This writes nothing${clause === null ? '.' : `: ${clause}`}` : `This ${does.join(' and ')}.${clause === null ? '' : ` ${clause}`}`;
  const first = `${head}${refused}`;
  const checked = counts.checked;
  if (checked.length === 0) return [first];
  const named = checked.length === 1 ? (checked[0] ?? '') : `${checked.slice(0, -1).join(', ')} and ${checked[checked.length - 1] ?? ''}`;
  return [first, `${plural(checked.length, 'stock', 'stocks')} ${checked.length === 1 ? 'is' : 'are'} written with a note to check: ${named}.`];
}
