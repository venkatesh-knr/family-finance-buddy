import { describe, expect, it } from 'vitest';
import { toFixFacts } from './toFixFacts.ts';

const name = (id: string): string => (id === 'h1' ? 'Axis Bluechip · Venkatesh' : 'Gold 22K · Asha');

describe('toFixFacts', () => {
  it('names the fund without the member and counts days from the day last read to today', () => {
    const facts = toFixFacts({
      today: '2026-12-11',
      stale: [
        { holdingId: 'h1', lastRead: '2026-12-02' },
        { holdingId: 'h2', lastRead: '2026-10-01' },
      ],
      holdingName: name,
      policies: [],
    });
    expect(facts.staleHoldings).toEqual([
      { id: 'h1', name: 'Axis Bluechip', daysOld: 9 },
      { id: 'h2', name: 'Gold 22K', daysOld: 71 },
    ]);
  });

  it('lists live policies with no renewal date, and neither a lapsed one nor one that has a date', () => {
    const facts = toFixFacts({
      today: '2026-12-11',
      stale: [],
      holdingName: name,
      policies: [
        { id: 'p1', name: 'Family floater', renewalOn: null, isLapsed: false },
        { id: 'p2', name: 'Old term plan', renewalOn: null, isLapsed: true },
        { id: 'p3', name: 'Motor', renewalOn: '2027-03-01', isLapsed: false },
      ],
    });
    expect(facts.policiesWithoutRenewal).toEqual([{ id: 'p1', name: 'Family floater' }]);
  });

  it('leaves the three kinds it cannot read empty', () => {
    const facts = toFixFacts({ today: '2026-12-11', stale: [], holdingName: name, policies: [] });
    expect([facts.unclosedMonths, facts.importLines, facts.cardsMissingStatement]).toEqual([[], [], []]);
  });
});
