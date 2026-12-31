import type { AppScreen } from './access.ts';

/**
 * The To fix list (docs/roadmap.md slice 4.8; the OverviewDailyUse board, phone 3).
 *
 * What makes a figure less sure than it looks, gathered in one place: each item says what is wrong, what it costs, and the one thing
 * to do about it, and can be put off for a week by the person looking. Pure: the facts are what the screens have already read, the
 * snoozes are the viewer's, and the date is passed in. It decides nothing about money and writes nothing.
 *
 * Snoozing is per person, and a snoozed item comes back on its own: after a week, or sooner if something new joins the group it was
 * snoozed for (a key carries what the group held, so a holding that has since gone stale is a different group).
 */

export type FixKind = 'old-price' | 'renewal-date' | 'month-not-closed' | 'import-decision' | 'card-statement';

export interface FixFacts {
  /** Readings older than the staleness rule allows, with how old. */
  readonly staleHoldings: readonly { readonly id: string; readonly name: string; readonly daysOld: number }[];
  /** Live policies with no renewal date, which therefore cannot reach the Calendar. */
  readonly policiesWithoutRenewal: readonly { readonly id: string; readonly name: string }[];
  /** Finished months that have not been closed. `month` is YYYY-MM and `name` the month as said ("November"). */
  readonly unclosedMonths: readonly { readonly month: string; readonly name: string; readonly fromBalances: boolean; readonly stated: boolean }[];
  /** Imported lines still waiting for somebody to say what they are. */
  readonly importLines: readonly { readonly id: string; readonly description: string }[];
  /** A card waiting for its statement dated in a finished month. No cycle end is given: it is on the statement that is not in. */
  readonly cardsMissingStatement: readonly {
    readonly accountId: string;
    readonly title: string;
    readonly month: string;
    /** The month as said ("November"). */
    readonly monthName: string;
    /** An owner or a partner: the only ones who may close a month without a card (card-cycles.md 2.4). */
    readonly mayCloseWithout: boolean;
  }[];
}

export interface FixItem {
  /** Stable for what the item is about; what a snooze is stored under. */
  readonly key: string;
  readonly kind: FixKind;
  readonly headline: string;
  /** What is wrong and what it costs, as one or two sentences. */
  readonly detail: string;
  readonly action: { readonly label: string; readonly screen: AppScreen };
}

/** What the database accepts as a snooze key (`snooze_fix`): short, lower case, no spaces. */
export const FIX_KEY_PATTERN = /^[a-z0-9:_.-]{1,80}$/;

/** A short stable fingerprint of a set of ids, so a group's key changes when its members do. FNV-1a, 32 bits. */
function fingerprint(ids: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const ch of [...ids].sort().join(',')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const days = (n: number): string => `${String(n)} ${n === 1 ? 'day' : 'days'}`;

/** At most three names, then a count of the rest. */
function nameThem(parts: readonly string[]): string {
  if (parts.length <= 3) return parts.join(', ');
  return `${parts.slice(0, 3).join(', ')} and ${String(parts.length - 3)} more`;
}

/**
 * The list, in the board's order, without what is snoozed; and how many are snoozed, so the screen can say so.
 * A snooze that is not a readable time is ignored: hiding something forever is worse than showing it again.
 */
export function toFixList(
  facts: FixFacts,
  snoozes: Readonly<Record<string, string>>,
  now: Date,
): { readonly items: readonly FixItem[]; readonly snoozed: number } {
  const all: FixItem[] = [];

  if (facts.staleHoldings.length > 0) {
    const n = facts.staleHoldings.length;
    all.push({
      key: `old-price:${fingerprint(facts.staleHoldings.map((h) => h.id))}`,
      kind: 'old-price',
      headline: n === 1 ? 'A holding has an old price' : `${String(n)} holdings have an old price`,
      detail: `${nameThem(facts.staleHoldings.map((h) => `${h.name} (${days(h.daysOld)})`))}. Net worth uses the last price until you record a new one.`,
      action: { label: 'Record prices', screen: 'holdings' },
    });
  }

  if (facts.policiesWithoutRenewal.length > 0) {
    const n = facts.policiesWithoutRenewal.length;
    all.push({
      key: `renewal-date:${fingerprint(facts.policiesWithoutRenewal.map((p) => p.id))}`,
      kind: 'renewal-date',
      headline: n === 1 ? 'A policy has no renewal date' : `${String(n)} policies have no renewal date`,
      detail: `${nameThem(facts.policiesWithoutRenewal.map((p) => p.name))}. ${n === 1 ? 'It cannot' : 'They cannot'} appear on the Calendar or in Reminders.`,
      action: { label: 'Add the date', screen: 'insurance' },
    });
  }

  for (const m of facts.unclosedMonths) {
    all.push({
      key: `month:${m.month}`,
      kind: 'month-not-closed',
      headline: `${m.name} is not closed`,
      detail: !m.fromBalances
        ? `Nobody has said what ${m.name} cost, so only what was itemised is counted.`
        : m.stated
          ? `${m.name} has a stated figure; the close from balances replaces it.`
          : `Spending for ${m.name} is itemised only; the close works it out from balances.`,
      action: { label: `Close ${m.name}`, screen: 'money' },
    });
  }

  for (const line of facts.importLines) {
    all.push({
      key: `import:${line.id}`,
      kind: 'import-decision',
      headline: 'An imported line needs a decision',
      detail: `${line.description}. It is left out until you say what it is.`,
      action: { label: 'Decide', screen: 'money' },
    });
  }

  for (const card of facts.cardsMissingStatement) {
    all.push({
      key: `card:${card.accountId}:${card.month}`,
      kind: 'card-statement',
      headline: 'A card statement is missing',
      detail: `${card.title}, no statement dated in ${card.monthName} yet.${card.mayCloseWithout ? ' The month can close without it, with a note.' : ''}`,
      action: { label: 'Import it', screen: 'money' },
    });
  }

  const active = (key: string): boolean => {
    const until = snoozes[key];
    if (until === undefined) return false;
    const t = Date.parse(until);
    return !Number.isNaN(t) && t > now.getTime();
  };

  const items = all.filter((item) => !active(item.key));
  return { items, snoozed: all.length - items.length };
}

/** What Overview's Needs attention shows of the list: the first two, and how many more there are. */
export function firstTwoAndCount(items: readonly FixItem[]): { readonly shown: readonly FixItem[]; readonly more: number } {
  return { shown: items.slice(0, 2), more: Math.max(0, items.length - 2) };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The snoozes to store after putting an item off for a week from now. Snoozes that have already run out are left out, since the list ignores them
 * and the column would otherwise grow for ever.
 */
export function putOff(snoozes: Readonly<Record<string, string>>, key: string, now: Date): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, until] of Object.entries(snoozes)) {
    const t = Date.parse(until);
    if (!Number.isNaN(t) && t > now.getTime()) next[k] = until;
  }
  next[key] = new Date(now.getTime() + WEEK_MS).toISOString();
  return next;
}

/** What the column holds, as a map of key to time; anything that is not a key and a text is dropped rather than trusted. */
export function readSnoozes(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (FIX_KEY_PATTERN.test(k) && typeof v === "string") out[k] = v;
  return out;
}
