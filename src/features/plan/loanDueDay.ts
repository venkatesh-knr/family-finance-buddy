/**
 * A loan's due day (docs/design/calendar.md section 9, question 4): the day of the month the instalment leaves. Pure: the words and the reading of a typed day.
 */

import type { CommitmentCadence } from '../../repo/types.ts';

const REFUSAL = 'The day is a whole day of the month, 1 to 31, or left empty.';

export type DueDayRead = { readonly ok: true; readonly day: number | null } | { readonly ok: false; readonly problem: string };

/** A typed day: empty is no day; anything but a whole number from 1 to 31 is refused with a sentence. */
export function parseDueDay(text: string): DueDayRead {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, day: null };
  if (!/^[1-9][0-9]?$/.test(trimmed)) return { ok: false, problem: REFUSAL };
  const day = Number(trimmed);
  return day >= 1 && day <= 31 ? { ok: true, day } : { ok: false, problem: REFUSAL };
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(day: number): string {
  const lastTwo = day % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${String(day)}th`;
  switch (day % 10) {
    case 1:
      return `${String(day)}st`;
    case 2:
      return `${String(day)}nd`;
    case 3:
      return `${String(day)}rd`;
    default:
      return `${String(day)}th`;
  }
}

/**
 * What a loan's day means for the Calendar, in words. A closed loan is not on it (CAL-I6) and neither is a loan that is not monthly, whose month is not recorded (CAL-I3), and the line says so
 * rather than describing events there are not. Null where there is nothing to say: no day on a loan that could have one, and no day on a closed loan.
 */
export function dueDayWords(day: number | null, cadence: CommitmentCadence, isClosed = false): string | null {
  if (isClosed) return day === null ? null : `Day ${String(day)} is kept. A closed loan is not on the Calendar.`;
  if (cadence !== 'monthly') {
    return day === null
      ? 'Only a monthly loan is on the Calendar, since the month is not recorded.'
      : `Day ${String(day)} is kept. Only a monthly loan is on the Calendar, since the month is not recorded.`;
  }
  if (day === null) return null;
  return day >= 29 ? `Leaves on the ${ordinal(day)} of each month, or the last day of a shorter one.` : `Leaves on the ${ordinal(day)} of each month.`;
}
