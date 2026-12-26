import { describe, expect, it, vi } from 'vitest';

/** The queries the export makes, and a database that answers no more than a thousand rows at a time. */
const asked: { table: string; filters: Record<string, unknown>; range: [number, number] | null }[] = [];
const tables: Record<string, Record<string, unknown>[]> = {};

function query(table: string) {
  const filters: Record<string, unknown> = {};
  let range: [number, number] | null = null;
  const builder = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    is: () => builder,
    eq: (column: string, value: unknown) => ((filters[column] = value), builder),
    in: (column: string, values: unknown[]) => ((filters[column] = values), builder),
    range: (from: number, to: number) => ((range = [from, to]), builder),
    then: (resolve: (answer: unknown) => void) => {
      asked.push({ table, filters, range });
      const found = (tables[table] ?? []).filter((row) =>
        Object.entries(filters).every(([column, value]) => !(column in row) || (Array.isArray(value) ? value.includes(row[column]) : row[column] === value)),
      );
      resolve({ data: range === null ? found.slice(0, 1000) : found.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)), error: null });
    },
  };
  return builder;
}

vi.mock('./client.ts', () => ({ supabase: () => ({ from: query }) }));
vi.mock('./account.ts', () => ({ currentAccountId: () => Promise.resolve('account-1') }));

const { readOwnHoldings } = await import('./holdingsExport.ts');

tables['membership'] = [{ user_account_id: 'account-1', member_id: 'me', household_id: 'house' }];
tables['member'] = [{ id: 'me', display_name: 'Me', colour: 'c1', status: 'active' }];
tables['instrument'] = [
  { id: 'i1', name: 'One', kind: 'equity', currency: 'INR', exposure_currency: 'INR', is_foreign_asset: false, status: 'active', symbol: 'ONE', isin: null, scheme: null },
];
const holding = (id: string, member: string) => ({ id, household_id: 'house', member_id: member, instrument_id: 'i1', quantity: '1', cost_minor: null, visibility: 'household', earmark: 'none', status: 'active', archived_at: null, opened_on: null });
tables['holding'] = [holding('mine', 'me'), holding('theirs', 'other')];
tables['lot'] = Array.from({ length: 1500 }, (_, n) => ({ id: `l${String(n)}`, household_id: 'house', holding_id: 'mine', acquired_on: '2026-01-01', quantity: '1', cost_minor: '100', currency: 'INR', kind: 'purchase', note: null }));

describe('reading one’s own holdings for the export', () => {
  it('asks for the member’s own holdings only, and for every purchase past the first thousand', async () => {
    const own = await readOwnHoldings('house');
    expect(own.householdId).toBe('house');
    expect(own.rows.holdings.map((h) => h.id)).toEqual(['mine']);
    expect(own.rows.lots).toHaveLength(1500);
    expect(asked.find((q) => q.table === 'holding')?.filters).toMatchObject({ household_id: 'house', member_id: 'me' });
    for (const q of asked.filter((q) => ['lot', 'disposal', 'valuation_snapshot'].includes(q.table))) expect(q.filters['holding_id']).toEqual(['mine']);
  });
});
