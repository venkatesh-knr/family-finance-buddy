import { describe, expect, it } from 'vitest';
import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_REMINDER_DAYS,
  formatRecoveryCode,
  isRecoveryCodeShape,
  normaliseRecoveryCode,
  recoveryCodesLeft,
  recoveryReminderDue,
  type RecoveryCodeRow,
} from './recoveryCode.ts';

/**
 * Recovery codes (docs/design/recovery.md, slice 4.6 A): the shape of a code, how a person's typing becomes one, and what the rows say about
 * how many are left. Pure; the date is passed in. The code itself is made and checked in the database, which is the only place that does either.
 */

describe('the alphabet and the count', () => {
  it('is the invite alphabet: thirty-two characters with no I, L, O or U', () => {
    expect(RECOVERY_CODE_ALPHABET).toBe('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
    expect(RECOVERY_CODE_ALPHABET).toHaveLength(32);
    for (const c of 'ILOU') expect(RECOVERY_CODE_ALPHABET).not.toContain(c);
  });

  it('is ten codes to a set (decision 1)', () => {
    expect(RECOVERY_CODE_COUNT).toBe(10);
  });
});

describe('formatRecoveryCode', () => {
  it('writes ten characters in two groups of five', () => {
    expect(formatRecoveryCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });

  it('leaves anything that is not ten characters as it was, rather than invent a code', () => {
    expect(formatRecoveryCode('ABC')).toBe('ABC');
    expect(formatRecoveryCode('')).toBe('');
  });
});

describe('normaliseRecoveryCode', () => {
  it('upper-cases and drops the hyphen, spaces and other separators a person types', () => {
    expect(normaliseRecoveryCode(' abcde-fghjk ')).toBe('ABCDEFGHJK');
    expect(normaliseRecoveryCode('abcde fghjk')).toBe('ABCDEFGHJK');
    expect(normaliseRecoveryCode('abcde_fghjk')).toBe('ABCDEFGHJK');
    expect(normaliseRecoveryCode('abcde\u2013fghjk')).toBe('ABCDEFGHJK');
  });

  it('does not guess at a misread character: an O stays an O and is then refused as not in the alphabet', () => {
    expect(normaliseRecoveryCode('abcdo-fghjk')).toBe('ABCDOFGHJK');
    expect(isRecoveryCodeShape(normaliseRecoveryCode('abcdo-fghjk'))).toBe(false);
  });
});

describe('isRecoveryCodeShape', () => {
  it('accepts ten characters of the alphabet', () => {
    expect(isRecoveryCodeShape('0123456789')).toBe(true);
    expect(isRecoveryCodeShape('ABCDEFGHJK')).toBe(true);
  });

  it('refuses the wrong length, lower case, a hyphen and the four letters that are not in it', () => {
    for (const bad of ['ABCDEFGHJ', 'ABCDEFGHJKM', 'abcdefghjk', 'ABCDE-FGHJK', 'ABCDEFGHJI', 'ABCDEFGHJL', 'ABCDEFGHJO', 'ABCDEFGHJU', '']) {
      expect(isRecoveryCodeShape(bad)).toBe(false);
    }
  });
});

const row = (over: Partial<RecoveryCodeRow>): RecoveryCodeRow => ({
  id: 'x',
  createdAt: '2026-12-22T00:00:00.000Z',
  usedAt: null,
  retiredAt: null,
  ...over,
});

describe('recoveryCodesLeft', () => {
  it('counts the codes that are neither spent nor retired', () => {
    const rows = [
      row({ id: '1' }),
      row({ id: '2', usedAt: '2026-12-23T00:00:00.000Z' }),
      row({ id: '3', retiredAt: '2026-12-24T00:00:00.000Z' }),
      row({ id: '4' }),
    ];
    expect(recoveryCodesLeft(rows)).toBe(2);
  });

  it('is none for a person who has never been given a set', () => {
    expect(recoveryCodesLeft([])).toBe(0);
  });
});

describe('recoveryReminderDue (decision 5: no expiry, and a reminder after a year)', () => {
  const NOW = new Date('2027-12-23T00:00:00Z');

  it('is not due for a person who has no set: there is nothing to renew, and a different prompt asks for one', () => {
    expect(recoveryReminderDue([], NOW)).toBe(false);
  });

  it('is due when the newest set is a year old or more, and not before', () => {
    expect(RECOVERY_REMINDER_DAYS).toBe(365);
    expect(recoveryReminderDue([row({ createdAt: '2026-12-23T00:00:00.000Z' })], NOW)).toBe(true);
    expect(recoveryReminderDue([row({ createdAt: '2026-12-24T00:00:00.000Z' })], NOW)).toBe(false);
  });

  it('counts from the newest set, so a regenerated set starts the year again', () => {
    expect(
      recoveryReminderDue(
        [row({ id: 'old', createdAt: '2025-01-01T00:00:00.000Z', retiredAt: '2027-12-01T00:00:00.000Z' }), row({ id: 'new', createdAt: '2027-12-01T00:00:00.000Z' })],
        NOW,
      ),
    ).toBe(false);
  });

  it('is not due when every code in the newest set is gone: that is a set to make, not a set to renew', () => {
    expect(recoveryReminderDue([row({ createdAt: '2025-01-01T00:00:00.000Z', retiredAt: '2025-06-01T00:00:00.000Z' })], NOW)).toBe(false);
  });
});
