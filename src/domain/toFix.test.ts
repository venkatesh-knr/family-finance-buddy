import { describe, expect, it } from 'vitest';
import { FIX_KEY_PATTERN, firstTwoAndCount, putOff, readSnoozes, toFixList, type FixFacts } from './toFix.ts';

/**
 * The To fix list (docs/roadmap.md slice 4.8; the OverviewDailyUse board, phone 3): what makes a figure less sure, each with its
 * consequence and one action, snoozable for a week by the person looking. A pure function of facts the screens already read and the
 * viewer's snoozes; the date is passed in.
 */

const NOW = new Date('2026-12-11T06:00:00Z');
const none: FixFacts = {
  staleHoldings: [],
  policiesWithoutRenewal: [],
  unclosedMonths: [],
  importLines: [],
  cardsMissingStatement: [],
};
const all: FixFacts = {
  staleHoldings: [
    { id: 'h1', name: 'Axis Bluechip', daysOld: 9 },
    { id: 'h2', name: 'Gold 22K', daysOld: 9 },
  ],
  policiesWithoutRenewal: [{ id: 'p1', name: 'Family health floater' }],
  unclosedMonths: [{ month: '2026-11', name: 'November', fromBalances: true, stated: false }],
  importLines: [{ id: 'l1', description: 'ICICI statement, 4 Dec: ₹2,500 from a person' }],
  cardsMissingStatement: [{ accountId: 'a1', title: 'Axis card', month: '2026-11', monthName: 'November', mayCloseWithout: true }],
};

describe('toFixList', () => {
  it('is empty when nothing needs fixing', () => {
    expect(toFixList(none, {}, NOW)).toEqual({ items: [], snoozed: 0 });
  });

  it('orders the kinds as the board does: prices, renewal dates, unclosed months, import decisions, card statements', () => {
    expect(toFixList(all, {}, NOW).items.map((i) => i.kind)).toEqual([
      'old-price',
      'renewal-date',
      'month-not-closed',
      'import-decision',
      'card-statement',
    ]);
  });

  it('says what is wrong, what it costs, and the one thing to do, in the board’s words', () => {
    const [price, policy, month, line, card] = toFixList(all, {}, NOW).items;
    expect(price).toMatchObject({
      headline: '2 holdings have an old price',
      detail: 'Axis Bluechip (9 days), Gold 22K (9 days). Net worth uses the last price until you record a new one.',
      action: { label: 'Record prices', screen: 'holdings' },
    });
    expect(policy).toMatchObject({
      headline: 'A policy has no renewal date',
      detail: 'Family health floater. It cannot appear on the Calendar or in Reminders.',
      action: { label: 'Add the date', screen: 'insurance' },
    });
    expect(month).toMatchObject({
      headline: 'November is not closed',
      detail: 'Spending for November is itemised only; the close works it out from balances.',
      action: { label: 'Close November', screen: 'money' },
    });
    expect(line).toMatchObject({
      headline: 'An imported line needs a decision',
      detail: 'ICICI statement, 4 Dec: ₹2,500 from a person. It is left out until you say what it is.',
      action: { label: 'Decide', screen: 'money' },
    });
    expect(card).toMatchObject({
      headline: 'A card statement is missing',
      detail: 'Axis card, no statement dated in November yet. The month can close without it, with a note.',
      action: { label: 'Import it', screen: 'money' },
    });
  });

  it('counts one day as a day and says a holding when there is one', () => {
    const r = toFixList({ ...none, staleHoldings: [{ id: 'h', name: 'Gold 22K', daysOld: 1 }] }, {}, NOW);
    expect(r.items[0]?.headline).toBe('A holding has an old price');
    expect(r.items[0]?.detail).toBe('Gold 22K (1 day). Net worth uses the last price until you record a new one.');
  });

  it('names three holdings and counts the rest, so a long list stays a line', () => {
    const many = ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({ id: `h${String(i)}`, name, daysOld: 5 }));
    expect(toFixList({ ...none, staleHoldings: many }, {}, NOW).items[0]?.detail).toBe(
      'A (5 days), B (5 days), C (5 days) and 2 more. Net worth uses the last price until you record a new one.',
    );
  });

  it('makes a month, a card and a line each its own item, and groups holdings and policies', () => {
    const r = toFixList(
      {
        ...none,
        policiesWithoutRenewal: [
          { id: 'p1', name: 'Term life' },
          { id: 'p2', name: 'Motor' },
        ],
        unclosedMonths: [
          { month: '2026-10', name: 'October', fromBalances: true, stated: false },
          { month: '2026-11', name: 'November', fromBalances: true, stated: false },
        ],
      },
      {},
      NOW,
    );
    expect(r.items.map((i) => i.headline)).toEqual([
      '2 policies have no renewal date',
      'October is not closed',
      'November is not closed',
    ]);
  });

  it('every key fits the database’s pattern and length', () => {
    for (const item of toFixList(all, {}, NOW).items) expect(item.key).toMatch(FIX_KEY_PATTERN);
  });
});

describe('who may do what, and what was stated', () => {
  const facts = (over: Partial<FixFacts>): FixFacts => ({ staleHoldings: [], policiesWithoutRenewal: [], unclosedMonths: [], importLines: [], cardsMissingStatement: [], ...over });

  it('does not tell a contributor the month can close without the card', () => {
    const { items } = toFixList(facts({ cardsMissingStatement: [{ accountId: 'a1', title: 'Axis card', month: '2026-11', monthName: 'November', mayCloseWithout: false }] }), {}, new Date('2026-12-05T00:00:00Z'));
    expect(items[0]?.detail).toBe('Axis card, no statement dated in November yet.');
  });

  it('does not call a stated month itemised only', () => {
    const { items } = toFixList(facts({ unclosedMonths: [{ month: '2026-11', name: 'November', fromBalances: true, stated: true }] }), {}, new Date('2026-12-05T00:00:00Z'));
    expect(items[0]?.detail).toBe('November has a stated figure; the close from balances replaces it.');
  });
});

describe('snoozing', () => {
  const key = (facts: FixFacts, kind: string) => toFixList(facts, {}, NOW).items.find((i) => i.kind === kind)?.key ?? '';

  it('hides an item snoozed until after now, and counts it', () => {
    const k = key(all, 'old-price');
    const r = toFixList(all, { [k]: '2026-12-18T06:00:00.000Z' }, NOW);
    expect(r.items.map((i) => i.kind)).not.toContain('old-price');
    expect(r.snoozed).toBe(1);
  });

  it('brings an item back when its snooze has run out, to the minute', () => {
    const k = key(all, 'old-price');
    expect(toFixList(all, { [k]: '2026-12-11T06:00:00.000Z' }, NOW).items.map((i) => i.kind)).toContain('old-price');
    expect(toFixList(all, { [k]: '2026-12-11T06:00:01.000Z' }, NOW).items.map((i) => i.kind)).not.toContain('old-price');
  });

  it('brings a snoozed group back when something new joins it', () => {
    const k = key(all, 'old-price');
    const worse: FixFacts = { ...all, staleHoldings: [...all.staleHoldings, { id: 'h3', name: 'HDFC FD', daysOld: 50 }] };
    expect(toFixList(worse, { [k]: '2026-12-18T06:00:00.000Z' }, NOW).items.map((i) => i.kind)).toContain('old-price');
  });

  it('does not bring a snoozed group back when the same holdings are a day older', () => {
    const k = key(all, 'old-price');
    const older: FixFacts = { ...all, staleHoldings: all.staleHoldings.map((h) => ({ ...h, daysOld: h.daysOld + 1 })) };
    expect(toFixList(older, { [k]: '2026-12-18T06:00:00.000Z' }, NOW).items.map((i) => i.kind)).not.toContain('old-price');
  });

  it('ignores a snooze it cannot read rather than hiding something forever', () => {
    const k = key(all, 'old-price');
    expect(toFixList(all, { [k]: 'next week' }, NOW).items.map((i) => i.kind)).toContain('old-price');
  });
});

describe('firstTwoAndCount', () => {
  const items = toFixList(all, {}, NOW).items;
  it('shows the first two and how many more there are', () => {
    const r = firstTwoAndCount(items);
    expect(r.shown.map((i) => i.kind)).toEqual(['old-price', 'renewal-date']);
    expect(r.more).toBe(3);
  });
  it('shows what there is when there are fewer than two', () => {
    expect(firstTwoAndCount(items.slice(0, 1))).toEqual({ shown: items.slice(0, 1), more: 0 });
    expect(firstTwoAndCount([])).toEqual({ shown: [], more: 0 });
  });
});

describe('putOff and readSnoozes', () => {
  it('puts an item off for seven days from now', () => {
    expect(putOff({}, 'old-price:abc', NOW)).toEqual({ 'old-price:abc': '2026-12-18T06:00:00.000Z' });
  });

  it('forgets the snoozes that have run out when it writes, so the stored list does not grow for ever', () => {
    const next = putOff(
      { 'month:2026-10': '2026-12-01T00:00:00.000Z', 'month:2026-11': '2026-12-12T00:00:00.000Z' },
      'old-price:abc',
      NOW,
    );
    expect(Object.keys(next).sort()).toEqual(['month:2026-11', 'old-price:abc']);
  });

  it('puts an item off again by seven days from now, not from the old end', () => {
    expect(putOff({ k: '2026-12-12T00:00:00.000Z' }, 'k', NOW)).toEqual({ k: '2026-12-18T06:00:00.000Z' });
  });

  it('reads what the database holds and drops whatever is not a key and a time', () => {
    expect(readSnoozes({ a: '2026-12-18T06:00:00.000Z', b: 5, 'bad key': '2026-12-18T06:00:00.000Z' })).toEqual({
      a: '2026-12-18T06:00:00.000Z',
    });
    expect(readSnoozes(null)).toEqual({});
    expect(readSnoozes([])).toEqual({});
    expect(readSnoozes('x')).toEqual({});
  });
});
