import { describe, expect, it } from 'vitest';
import { toFixFacts } from './toFixFacts.ts';

const name = (id: string): string => (id === 'h1' ? 'Axis Bluechip · Venkatesh' : 'Gold 22K · Asha');

describe('toFixFacts', () => {
  it('names the fund without the member and counts days from the day last read to today', () => {
    const facts = toFixFacts({ money: { unclosedMonths: [], cardsMissingStatement: [] },
      today: '2026-12-11',
      stale: [
        { holdingId: 'h1', lastRead: '2026-10-20' },
        { holdingId: 'h2', lastRead: '2026-10-01' },
      ],
      holdingName: name,
      policies: [],
    });
    expect(facts.staleHoldings).toEqual([
      { id: 'h1', name: 'Axis Bluechip', daysOld: 52 },
      { id: 'h2', name: 'Gold 22K', daysOld: 71 },
    ]);
  });

  it('leaves out a price that is behind a future-dated reading and not old by today', () => {
    const facts = toFixFacts({ money: { unclosedMonths: [], cardsMissingStatement: [] },
      today: '2026-12-11',
      stale: [{ holdingId: 'h1', lastRead: '2026-12-02' }, { holdingId: 'h2', lastRead: '2027-08-31' }],
      holdingName: name,
      policies: [],
    });
    expect(facts.staleHoldings).toEqual([]);
  });

  it('lists live policies with no renewal date, and neither a lapsed one nor one that has a date', () => {
    const facts = toFixFacts({ money: { unclosedMonths: [], cardsMissingStatement: [] },
      today: '2026-12-11',
      stale: [],
      holdingName: name,
      policies: [
        { id: 'p1', name: 'Family floater', renewalOn: null, isLapsed: false, premiumsEndOn: null },
        { id: 'p2', name: 'Old term plan', renewalOn: null, isLapsed: true, premiumsEndOn: null },
        { id: 'p3', name: 'Motor', renewalOn: '2027-03-01', isLapsed: false, premiumsEndOn: null },
      ],
    });
    expect(facts.policiesWithoutRenewal).toEqual([{ id: 'p1', name: 'Family floater' }]);
  });

  it('leaves out a policy whose premiums have ended, which a renewal date would not put on the Calendar', () => {
    const facts = toFixFacts({ money: { unclosedMonths: [], cardsMissingStatement: [] },
      today: '2026-12-11',
      stale: [],
      holdingName: name,
      policies: [
        { id: 'p1', name: 'Paid up', renewalOn: null, isLapsed: false, premiumsEndOn: '2026-06-01' },
        { id: 'p2', name: 'Ends today', renewalOn: null, isLapsed: false, premiumsEndOn: '2026-12-11' },
      ],
    });
    expect(facts.policiesWithoutRenewal).toEqual([{ id: 'p2', name: 'Ends today' }]);
  });

  it('keeps the member when two holdings would otherwise have the same name', () => {
    const facts = toFixFacts({ money: { unclosedMonths: [], cardsMissingStatement: [] },
      today: '2026-12-11',
      stale: [
        { holdingId: 'a', lastRead: '2026-10-20' },
        { holdingId: 'b', lastRead: '2026-10-20' },
        { holdingId: 'c', lastRead: '2026-10-20' },
      ],
      holdingName: (id) => (id === 'c' ? 'Gold 22K · Asha' : id === 'a' ? 'Axis Bluechip · Venkatesh' : 'Axis Bluechip · Asha'),
      policies: [],
    });
    expect(facts.staleHoldings.map((h) => h.name)).toEqual(['Axis Bluechip · Venkatesh', 'Axis Bluechip · Asha', 'Gold 22K']);
  });

  it('passes the month and card facts through and keeps no imported line waiting', () => {
    const facts = toFixFacts({ money: { unclosedMonths: [], cardsMissingStatement: [] }, today: '2026-12-11', stale: [], holdingName: name, policies: [] });
    expect([facts.unclosedMonths, facts.importLines, facts.cardsMissingStatement]).toEqual([[], [], []]);
  });
});
