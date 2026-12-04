import { describe, expect, it } from 'vitest';
import { dueDayWords, ordinal, parseDueDay } from './loanDueDay.ts';

describe('the day of the month a loan’s instalment leaves', () => {
  it('reads a day from 1 to 31, and nothing as no day', () => {
    expect(parseDueDay('5')).toEqual({ ok: true, day: 5 });
    expect(parseDueDay(' 31 ')).toEqual({ ok: true, day: 31 });
    expect(parseDueDay('')).toEqual({ ok: true, day: null });
    expect(parseDueDay('   ')).toEqual({ ok: true, day: null });
  });

  it('refuses a day that is not a whole day of a month, with a sentence', () => {
    for (const text of ['0', '32', '-1', '5.5', 'fifth', '1e1', '05th']) {
      const read = parseDueDay(text);
      expect(read.ok, text).toBe(false);
      if (!read.ok) expect(read.problem).toMatch(/1 to 31/);
    }
  });

  it('says a day as a person does', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 30, 31].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th', '31st']);
  });

  it('says what the Calendar does with it: a monthly loan has events, and a short month uses its last day', () => {
    expect(dueDayWords(5, 'monthly')).toBe('Leaves on the 5th of each month.');
    expect(dueDayWords(30, 'monthly')).toBe('Leaves on the 30th of each month, or the last day of a shorter one.');
    expect(dueDayWords(31, 'monthly')).toBe('Leaves on the 31st of each month, or the last day of a shorter one.');
    expect(dueDayWords(29, 'monthly')).toBe('Leaves on the 29th of each month, or the last day of a shorter one.');
  });

  it('says a day on a loan that is not monthly is kept and is not on the Calendar, and says nothing where there is no day', () => {
    expect(dueDayWords(5, 'quarterly')).toBe('Day 5 is kept. Only a monthly loan is on the Calendar, since the month is not recorded.');
    expect(dueDayWords(null, 'monthly')).toBeNull();
    expect(dueDayWords(null, 'yearly')).toBe('Only a monthly loan is on the Calendar, since the month is not recorded.');
  });

  it('CAL-I6 — says a closed loan is not on the Calendar, whatever its cadence, and nothing where it has no day', () => {
    expect(dueDayWords(5, 'monthly', true)).toBe('Day 5 is kept. A closed loan is not on the Calendar.');
    expect(dueDayWords(5, 'yearly', true)).toBe('Day 5 is kept. A closed loan is not on the Calendar.');
    expect(dueDayWords(null, 'monthly', true)).toBeNull();
  });
});
