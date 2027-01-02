import { describe, expect, it } from 'vitest';
import { checkHealth } from './lib/health.mjs';

/**
 * The scheduled health check's verdict (docs/roadmap.md slice 4.7): the site answers, the last backup is under 26
 * hours old, and, when any holding is priced by a feed, the last price fetch is under 35 days old. The clock is passed in. Known answers at the boundaries,
 * and the cases where a reading is missing, because a missing reading is a failure and not a pass.
 */

const NOW = new Date('2026-12-12T03:00:00Z');
const hoursAgo = (h) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const good = { siteStatus: 200, siteHasApp: true, lastBackupAt: hoursAgo(6.5), lastPriceFetchAt: hoursAgo(20), pricedByFeed: 3 };

describe('checkHealth', () => {
  it('is healthy when all three hold', () => {
    expect(checkHealth(good, NOW)).toEqual({ ok: true, problems: [] });
  });

  it('accepts a backup exactly 26 hours old and refuses one a minute older', () => {
    expect(checkHealth({ ...good, lastBackupAt: hoursAgo(26) }, NOW).ok).toBe(true);
    const r = checkHealth({ ...good, lastBackupAt: new Date(NOW.getTime() - (26 * 60 + 1) * 60_000).toISOString() }, NOW);
    expect(r.problems).toEqual(['The last backup is 26 hours old; it should be under 26.']);
  });

  it('accepts a price fetched exactly 35 days ago and refuses one a minute older', () => {
    expect(checkHealth({ ...good, lastPriceFetchAt: hoursAgo(35 * 24) }, NOW).ok).toBe(true);
    const r = checkHealth({ ...good, lastPriceFetchAt: new Date(NOW.getTime() - (35 * 24 * 60 + 1) * 60_000).toISOString() }, NOW);
    expect(r.problems).toEqual(['The last price fetch is 35 days old; it should be under 35.']);
  });

  it('does not ask about prices when no holding is priced by a feed, since nothing can be fetched', () => {
    expect(checkHealth({ ...good, pricedByFeed: 0, lastPriceFetchAt: null }, NOW)).toEqual({ ok: true, problems: [] });
    expect(checkHealth({ ...good, pricedByFeed: 0, lastPriceFetchAt: hoursAgo(5000) }, NOW).ok).toBe(true);
  });

  it('still asks about prices when it could not tell whether any holding has a feed', () => {
    expect(checkHealth({ ...good, pricedByFeed: null, lastPriceFetchAt: null }, NOW).problems).toEqual(['No price fetch could be found.']);
  });

  it('refuses a site that does not answer 200', () => {
    expect(checkHealth({ ...good, siteStatus: 503 }, NOW).problems).toEqual(['The site answered 503, not 200.']);
    expect(checkHealth({ ...good, siteStatus: null }, NOW).problems).toEqual(['The site did not answer.']);
  });

  it('refuses a 200 that is not the app, such as a Pages error page', () => {
    expect(checkHealth({ ...good, siteHasApp: false }, NOW).problems).toEqual(['The site answered, but the page is not the app.']);
  });

  it('refuses a backup or a price it could not read, rather than passing', () => {
    expect(checkHealth({ ...good, lastBackupAt: null }, NOW).problems).toEqual(['No backup could be found.']);
    expect(checkHealth({ ...good, lastPriceFetchAt: null }, NOW).problems).toEqual(['No price fetch could be found.']);
  });

  it('refuses a time it cannot read', () => {
    expect(checkHealth({ ...good, lastBackupAt: 'yesterday' }, NOW).problems).toEqual(['The last backup time is not a date: "yesterday".']);
  });

  it('reports every problem, not only the first', () => {
    const r = checkHealth({ siteStatus: 500, siteHasApp: false, lastBackupAt: null, lastPriceFetchAt: hoursAgo(1000), pricedByFeed: 1 }, NOW);
    expect(r.problems).toHaveLength(3); // the site, the backup, the price: a 500 is one problem, not also "not the app"
  });

  it('treats a time in the future as a fault, not as fresh', () => {
    const r = checkHealth({ ...good, lastBackupAt: hoursAgo(-5) }, NOW);
    expect(r.problems).toEqual(['The last backup is dated in the future (5 hours ahead); the clock or the record is wrong.']);
  });
});
