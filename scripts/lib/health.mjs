/**
 * The verdict of the scheduled health check (docs/roadmap.md slice 4.7): the site answers and is the app, the last
 * backup is under 26 hours old, and the last price fetch is under 35 days old. Prices are fetched only when a person
 * presses refresh, so 35 days allows for a monthly habit; and with no holding priced by a feed there is nothing to
 * fetch, so the price is not asked about. A pure function: the readings and the
 * clock are passed in, so the workflow does the looking and this does the judging, and the boundaries can be tested.
 *
 * A reading that is missing or unreadable is a problem and never a pass: a check that goes quiet when its source
 * disappears is worse than no check.
 */

export const MAX_BACKUP_HOURS = 26;
export const MAX_PRICE_DAYS = 35;

/** Whole hours between then and now, or an error string if `then` is not a usable time. */
function ageHours(then, now, label) {
  const t = new Date(then);
  if (Number.isNaN(t.getTime())) return { error: `The ${label} time is not a date: "${String(then)}".` };
  return { hours: (now.getTime() - t.getTime()) / 3_600_000 };
}

function judgeAge(then, now, { missing, label, subject, max, unit = 'hours', hoursIn = 1 }) {
  if (then === null || then === undefined || then === '') return missing;
  const a = ageHours(then, now, label);
  if (a.error !== undefined) return a.error;
  if (a.hours < 0) {
    return `The ${subject} is dated in the future (${String(Math.round(-a.hours))} hours ahead); the clock or the record is wrong.`;
  }
  const age = a.hours / hoursIn;
  if (age > max) return `The ${subject} is ${String(Math.floor(age))} ${unit} old; it should be under ${String(max)}.`;
  return null;
}

/** { ok, problems }. `now` is a Date. */
export function checkHealth({ siteStatus, siteHasApp, lastBackupAt, lastPriceFetchAt, pricedByFeed }, now) {
  const problems = [];

  if (siteStatus === null || siteStatus === undefined) problems.push('The site did not answer.');
  else if (siteStatus !== 200) problems.push(`The site answered ${String(siteStatus)}, not 200.`);
  else if (siteHasApp !== true) problems.push('The site answered, but the page is not the app.');

  const backup = judgeAge(lastBackupAt, now, {
    missing: 'No backup could be found.',
    label: 'last backup',
    subject: 'last backup',
    max: MAX_BACKUP_HOURS,
  });
  if (backup !== null) problems.push(backup);

  // Only a count of zero excuses the price: a count that could not be read does not.
  const price =
    pricedByFeed === 0
      ? null
      : judgeAge(lastPriceFetchAt, now, {
          missing: 'No price fetch could be found.',
          label: 'last price fetch',
          subject: 'last price fetch',
          max: MAX_PRICE_DAYS,
          unit: 'days',
          hoursIn: 24,
        });
  if (price !== null) problems.push(price);

  return { ok: problems.length === 0, problems };
}
