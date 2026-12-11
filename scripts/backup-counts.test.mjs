import { describe, expect, it } from 'vitest';
import { compareCounts, parseCounts } from './lib/backup-counts.mjs';

/**
 * What a restore drill concludes from three row counts: the source before the dump, the source after it,
 * and the restored copy. Known answers, and mostly the drill failing: a restore that lost a table, lost a
 * row, grew a row, or was compared against nothing.
 */

const counts = (o) => new Map(Object.entries(o));

describe('parseCounts', () => {
  it('reads one table and its count a line, tab or pipe separated', () => {
    expect([...parseCounts('household\t2\nmember|5\n')]).toEqual([['household', 2], ['member', 5]]);
  });
  it('ignores blank lines and surrounding space', () => {
    expect([...parseCounts('\n  audit_log\t10  \n\n')]).toEqual([['audit_log', 10]]);
  });
  it('refuses a line that is not a count', () => {
    expect(() => parseCounts('household\tmany')).toThrow(/household/);
  });
});

describe('compareCounts', () => {
  const src = { household: 2, member: 5, audit_log: 40 };

  it('passes when every table came back with the same number of rows', () => {
    expect(compareCounts({ before: counts(src), after: counts(src), restored: counts(src) }).problems).toEqual([]);
  });

  it('names a table that did not come back', () => {
    const { problems } = compareCounts({ before: counts(src), after: counts(src), restored: counts({ household: 2, member: 5 }) });
    expect(problems).toEqual(['audit_log: in the source (40 rows) and missing from the restored copy']);
  });

  it('names a table the restore invented', () => {
    const { problems } = compareCounts({ before: counts(src), after: counts(src), restored: counts({ ...src, extra: 1 }) });
    expect(problems).toEqual(['extra: in the restored copy and not in the source']);
  });

  it('names a table that lost rows, with both numbers', () => {
    const { problems } = compareCounts({ before: counts(src), after: counts(src), restored: counts({ ...src, member: 4 }) });
    expect(problems).toEqual(['member: 5 rows in the source, 4 restored']);
  });

  it('names a table that gained rows, which a restore must never do', () => {
    const { problems } = compareCounts({ before: counts(src), after: counts(src), restored: counts({ ...src, household: 3 }) });
    expect(problems).toEqual(['household: 2 rows in the source, 3 restored']);
  });

  it('accepts a table that changed while the dump ran, if the restore holds a count it passed through', () => {
    const before = counts(src);
    const after = counts({ ...src, audit_log: 42 });
    expect(compareCounts({ before, after, restored: counts({ ...src, audit_log: 41 }) })).toEqual({
      problems: [],
      moved: ['audit_log (40 to 42)'],
    });
  });

  it('refuses a moving table whose restored count is outside what the source held', () => {
    const { problems } = compareCounts({
      before: counts(src),
      after: counts({ ...src, audit_log: 42 }),
      restored: counts({ ...src, audit_log: 43 }),
    });
    expect(problems).toEqual(['audit_log: 40 to 42 rows while it was dumped, 43 restored']);
  });

  it('refuses a source with no rows at all, which proves nothing', () => {
    const empty = counts({ household: 0, member: 0 });
    expect(compareCounts({ before: empty, after: empty, restored: empty }).problems).toEqual([
      'the source holds no rows in any table, so this restore proves nothing',
    ]);
  });

  it('refuses a source with no tables', () => {
    const none = counts({});
    expect(compareCounts({ before: none, after: none, restored: none }).problems).toEqual([
      'the source has no tables to compare',
    ]);
  });
});
