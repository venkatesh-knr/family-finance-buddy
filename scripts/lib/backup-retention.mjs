// Which stored backups stay, which go, and whether a new dump is believable (docs/runbook-restore.md; roadmap
// slice 4.10). Pure: tags and sizes in, an answer out.
//
// A backup's time is read from its tag, `backup-YYYYMMDDTHHMMSSZ`, and not from the release's creation date: GitHub
// dates a release by the commit its tag points to, which in a repository holding only a README is the same for all.

const TAG = /^backup-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;

const DAILY = 7;
const WEEKLY = 4;
const MONTHLY = 12;

const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;

/** The UTC time a backup tag names, or null for any other tag. */
export function takenAt(tag) {
  const m = TAG.exec(tag);
  if (m === null) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  const at = new Date(iso);
  // A thirteenth month or a 41st day is not a time, however it is written.
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 19) !== iso.slice(0, 19) ? null : iso;
}

/** The backup tags, newest first. */
const newestFirst = (tags) => tags.filter((t) => takenAt(t) !== null).sort().reverse();

export function latestBackup(tags) {
  return newestFirst(tags)[0] ?? null;
}

/** The day, the Monday-started week and the month a backup falls in, on India's calendar. */
function periods(tag) {
  const india = new Date(Date.parse(takenAt(tag)) + IST_MS);
  const day = india.toISOString().slice(0, 10);
  const sinceMonday = (india.getUTCDay() + 6) % 7;
  const week = new Date(india.getTime() - sinceMonday * DAY_MS).toISOString().slice(0, 10);
  return { day, week, month: day.slice(0, 7) };
}

/**
 * Keeps the newest backup of each of the last 7 days, 4 weeks and 12 months **that have one**, so a run of failed
 * nights prunes nothing away. Everything else that is a backup goes; any other tag is left alone.
 */
export function planPrune(tags) {
  const ordered = newestFirst(tags);
  const keep = new Set();
  for (const [period, count] of [['day', DAILY], ['week', WEEKLY], ['month', MONTHLY]]) {
    const seen = new Set();
    for (const tag of ordered) {
      const key = periods(tag)[period];
      if (seen.has(key)) continue;
      if (seen.size === count) break;
      seen.add(key);
      keep.add(tag);
    }
  }
  return { keep: ordered.filter((t) => keep.has(t)), remove: ordered.filter((t) => !keep.has(t)) };
}

/** Why the new backup must not be stored, or null when it may be. */
export function judgeSize(bytes, lastBytes) {
  if (!(bytes > 0)) return 'The new backup is empty.';
  if (lastBytes !== null && bytes * 2 < lastBytes) {
    return `The new backup is ${String(bytes)} bytes, under half of the last good one (${String(lastBytes)} bytes).`;
  }
  return null;
}
