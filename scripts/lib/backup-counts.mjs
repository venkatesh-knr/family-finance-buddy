/**
 * What a restore drill concludes from row counts (docs/runbook-restore.md; roadmap slice 4.5).
 *
 * Three counts per table: the source before the dump, the source after it (a live database moves while a
 * dump runs, so a table is allowed to differ between the two), and the restored copy. The restored copy must
 * hold exactly what the source held, or, for a table that moved, a number the source passed through. A
 * restore that proves its own emptiness proves nothing, so an empty source is itself a failure.
 */

/** Lines of `table<TAB or |>count` into a Map. Blank lines are ignored; anything else must be a count. */
export function parseCounts(text) {
  const out = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    const m = /^([A-Za-z0-9_]+)\s*[\t|]\s*(\d+)$/.exec(line);
    if (m === null) throw new Error(`Not a table count: "${line}" (${line.split(/[\t|]/)[0]})`);
    out.set(m[1], Number(m[2]));
  }
  return out;
}

/** { problems, moved }: what is wrong, and which tables moved while the dump ran. */
export function compareCounts({ before, after, restored }) {
  const problems = [];
  const moved = [];

  if (before.size === 0) return { problems: ['the source has no tables to compare'], moved };

  let total = 0;
  for (const n of before.values()) total += n;
  if (total === 0) return { problems: ['the source holds no rows in any table, so this restore proves nothing'], moved };

  for (const [table, was] of before) {
    const now = after.get(table) ?? was;
    const got = restored.get(table);
    if (got === undefined) {
      problems.push(`${table}: in the source (${String(was)} rows) and missing from the restored copy`);
      continue;
    }
    if (was === now) {
      if (got !== was) problems.push(`${table}: ${String(was)} rows in the source, ${String(got)} restored`);
      continue;
    }
    const low = Math.min(was, now);
    const high = Math.max(was, now);
    moved.push(`${table} (${String(was)} to ${String(now)})`);
    if (got < low || got > high) {
      problems.push(`${table}: ${String(was)} to ${String(now)} rows while it was dumped, ${String(got)} restored`);
    }
  }

  for (const table of restored.keys()) {
    if (!before.has(table)) problems.push(`${table}: in the restored copy and not in the source`);
  }

  return { problems, moved };
}
