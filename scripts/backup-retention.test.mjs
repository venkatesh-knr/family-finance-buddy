import { describe, expect, it } from 'vitest';
import { judgeSize, latestBackup, planPrune, takenAt } from './lib/backup-retention.mjs';

/**
 * Which stored backups go, which stay, and whether a new dump is believable (docs/roadmap.md slice 4.10):
 * 7 daily, 4 weekly and 12 monthly, on India's calendar; nothing that is not a backup is ever removed; a
 * dump that is empty or under half the last good one is refused. The time of a backup is read from its tag,
 * because a release's own creation date is the date of the commit its tag points to.
 */

/** A tag for a backup taken at 02:00 India time on the given India date (20:30 UTC the evening before). */
const nightly = (indiaDate) => {
  const at = new Date(`${indiaDate}T02:00:00+05:30`).toISOString();
  return `backup-${at.slice(0, 19).replace(/[-:]/g, '')}Z`;
};

/** Every night from `from` to `to`, both included. */
const nights = (from, to) => {
  const out = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(nightly(d.toISOString().slice(0, 10)));
  }
  return out;
};

const kept = (tags) => planPrune(tags).keep;

describe('takenAt', () => {
  it('reads the UTC time out of a backup tag', () => {
    expect(takenAt('backup-20270102T203000Z')).toBe('2027-01-02T20:30:00Z');
  });
  it('is null for any other tag, and for a time that is not one', () => {
    expect(takenAt('v0.4.0')).toBe(null);
    expect(takenAt('backup-latest')).toBe(null);
    expect(takenAt('backup-20271341T203000Z')).toBe(null);
  });
});

describe('latestBackup', () => {
  it('is the newest by the time in the tag, whatever the order given', () => {
    expect(latestBackup(['backup-20270101T203000Z', 'v1', 'backup-20270103T203000Z', 'backup-20270102T203000Z'])).toBe(
      'backup-20270103T203000Z',
    );
  });
  it('is null when there is no backup', () => {
    expect(latestBackup(['v1'])).toBe(null);
    expect(latestBackup([])).toBe(null);
  });
});

describe('planPrune', () => {
  it('removes nothing from a week of nightly backups', () => {
    expect(planPrune(nights('2027-01-01', '2027-01-07')).remove).toEqual([]);
  });

  it('keeps 7 days, then the last of each of 4 weeks and of 12 months', () => {
    // Nightly from 1 January 2026 to Wednesday 17 March 2027.
    const tags = nights('2026-01-01', '2027-03-17');
    expect(kept(tags).sort()).toEqual(
      [
        // 7 daily
        ...nights('2027-03-11', '2027-03-17'),
        // 4 weekly: the newest of this week (17 March, already kept), then of the three before it (Sundays)
        nightly('2027-03-07'),
        nightly('2027-02-28'),
        // 12 monthly: April 2026 to February 2027 by their last night (March 2027 is the 17th)
        nightly('2027-01-31'),
        nightly('2026-12-31'),
        nightly('2026-11-30'),
        nightly('2026-10-31'),
        nightly('2026-09-30'),
        nightly('2026-08-31'),
        nightly('2026-07-31'),
        nightly('2026-06-30'),
        nightly('2026-05-31'),
        nightly('2026-04-30'),
      ].sort(),
    );
    expect(planPrune(tags).remove).toHaveLength(tags.length - kept(tags).length);
  });

  it('counts days by India’s calendar: 20:30 UTC is the next day there', () => {
    // 31 January 02:00 IST and 1 February 02:00 IST are both 30 and 31 January in UTC.
    const months = [nightly('2027-01-31'), ...nights('2027-02-01', '2027-02-28'), ...nights('2027-03-01', '2027-03-20')];
    expect(kept(months)).toContain(nightly('2027-01-31'));
  });

  it('keeps only the newest of one day', () => {
    const first = 'backup-20270102T040000Z';
    const second = 'backup-20270102T090000Z';
    expect(planPrune([first, second])).toEqual({ keep: [second], remove: [first] });
  });

  it('counts the days that have a backup, so a month of failures prunes nothing away', () => {
    const old = nights('2026-06-01', '2026-06-07');
    expect(planPrune(old).remove).toEqual([]);
    expect(kept([...old, nightly('2027-01-01')])).toEqual(expect.arrayContaining([...old.slice(1), nightly('2027-01-01')]));
  });

  it('never removes a tag that is not a backup', () => {
    expect(planPrune(['v1', 'notes', 'backup-latest']).remove).toEqual([]);
  });
});

describe('judgeSize', () => {
  it('accepts the first backup, and one exactly half the last', () => {
    expect(judgeSize(1000, null)).toBe(null);
    expect(judgeSize(500, 1000)).toBe(null);
  });
  it('refuses an empty dump, even as the first', () => {
    expect(judgeSize(0, null)).toBe('The new backup is empty.');
    expect(judgeSize(Number.NaN, 1000)).toBe('The new backup is empty.');
  });
  it('refuses one under half the last good one', () => {
    expect(judgeSize(499, 1000)).toBe('The new backup is 499 bytes, under half of the last good one (1000 bytes).');
  });
});
