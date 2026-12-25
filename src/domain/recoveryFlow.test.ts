/**
 * What the recovery screens decide (docs/design/recovery.md, slice 4.6 A): when to show a set of codes, what a refusal says, what the
 * downloaded file holds, and who is shown that a code was used.
 */

import { describe, expect, it } from 'vitest';
import {
  RECOVERY_NOTICE_DAYS,
  codeProblem,
  newestSet,
  recoveryFileText,
  recoveryNotices,
  shouldOfferRecoveryCodes,
  triesLeftText,
} from './recoveryFlow.ts';
import type { RecoveryCodeRow } from './recoveryCode.ts';

describe('when a new set of codes is shown', () => {
  const made = '2026-12-11T10:00:00Z';
  const later = '2026-12-20T10:00:00Z';
  const code = (createdAt: string, over: Partial<RecoveryCodeRow> = {}): RecoveryCodeRow => ({
    id: createdAt + String(over.usedAt ?? ''),
    createdAt,
    usedAt: null,
    retiredAt: null,
    ...over,
  });
  const quiet = { unconfirmedSet: null, justPassedSecondFactor: false, rows: [code(made)] };

  it('is shown after the authenticator code to a person with none left', () => {
    expect(shouldOfferRecoveryCodes({ ...quiet, justPassedSecondFactor: true, rows: [] })).toBe(true);
    expect(shouldOfferRecoveryCodes({ ...quiet, justPassedSecondFactor: true, rows: [code(made, { usedAt: later })] })).toBe(true);
  });

  it('is not shown after the authenticator code to a person who has some', () => {
    expect(shouldOfferRecoveryCodes({ ...quiet, justPassedSecondFactor: true })).toBe(false);
  });

  it('is not sprung on a session that was already open', () => {
    expect(shouldOfferRecoveryCodes({ ...quiet, rows: [] })).toBe(false);
  });

  it('is shown again when the set that was never ticked as kept is still the newest', () => {
    expect(shouldOfferRecoveryCodes({ ...quiet, unconfirmedSet: made })).toBe(true);
  });

  it('leaves a later set alone: an old tick owed on this device never retires codes made since on another', () => {
    const rows = [code(made, { retiredAt: later }), code(later)];
    expect(shouldOfferRecoveryCodes({ ...quiet, unconfirmedSet: made, rows })).toBe(false);
  });

  it('is never shown when the codes could not be read, so a missing table or a dead network does not stand in the way of signing in', () => {
    expect(shouldOfferRecoveryCodes({ unconfirmedSet: made, justPassedSecondFactor: true, rows: null })).toBe(false);
  });
});

describe('what a wrong code says', () => {
  it('counts the tries left before the pause', () => {
    expect(triesLeftText(3)).toBe('That code is not right. 3 more tries, then codes are paused for an hour.');
    expect(triesLeftText(1)).toBe('That code is not right. 1 more try, then codes are paused for an hour.');
  });

  it('says only that it is not right when there is no count', () => {
    expect(triesLeftText(null)).toBe('That code is not right.');
  });
});

describe('a code that cannot be right is not sent, so it costs no try', () => {
  it('is fine as typed from paper, with or without the dash', () => {
    expect(codeProblem('h2r8v-6njtc')).toBeNull();
    expect(codeProblem('H2R8V6NJTC')).toBeNull();
  });

  it('asks for all ten', () => {
    expect(codeProblem('H2R8V-6NJT')).toBe('A recovery code is ten letters and numbers.');
    expect(codeProblem('')).toBe('A recovery code is ten letters and numbers.');
  });

  it('names the four letters a code never has, without guessing which was meant', () => {
    expect(codeProblem('H2R8V-6NJTO')).toBe('Codes never use the letters I, L, O or U. Check your paper.');
  });
});

describe('the downloaded file', () => {
  const text = recoveryFileText(['7KQ3MXW9PD', 'H2R8V6NJTC'], '22 Dec 2026');

  it('lists every code as it is written on paper, numbered', () => {
    expect(text).toContain('1. 7KQ3M-XW9PD');
    expect(text).toContain('2. H2R8V-6NJTC');
  });

  it('says when they were made, that each works once, and to keep the file off the phone', () => {
    expect(text).toContain('Made 22 Dec 2026');
    expect(text).toContain('Each code works once.');
    expect(text).toContain('Keep this somewhere other than your phone');
  });

  it('holds no email address and no name of a person', () => {
    expect(text).not.toContain('@');
    expect(text.split('\n')[0]).toBe('famfinast recovery codes');
  });
});

describe('the newest set, as Profile states it', () => {
  const row = (id: string, createdAt: string, over: Partial<RecoveryCodeRow> = {}): RecoveryCodeRow => ({
    id,
    createdAt,
    usedAt: null,
    retiredAt: null,
    ...over,
  });

  it('counts what is left and what was used in the newest set only', () => {
    const rows = [
      row('a', '2025-01-01T00:00:00Z', { retiredAt: '2026-01-01T00:00:00Z' }),
      row('b', '2026-01-01T00:00:00Z'),
      row('c', '2026-01-01T00:00:00Z', { usedAt: '2026-02-01T00:00:00Z' }),
    ];
    expect(newestSet(rows)).toEqual({ left: 1, used: 1, total: 2, madeAt: '2026-01-01T00:00:00Z' });
  });

  it('is nothing for a person with no codes', () => {
    expect(newestSet([])).toBeNull();
  });

  it('is nothing when the newest set was retired unused, which is the same as not having one', () => {
    expect(newestSet([row('a', '2026-01-01T00:00:00Z', { retiredAt: '2026-01-02T00:00:00Z' })])).toBeNull();
  });

  it('still counts a set that is all used, which is what tells a person to make another', () => {
    expect(newestSet([row('a', '2026-01-01T00:00:00Z', { usedAt: '2026-02-01T00:00:00Z' })])).toMatchObject({ left: 0, used: 1 });
  });
});

describe('the notice that a recovery code was used', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  const use = { id: '1', memberId: 'asha', at: '2026-12-22T10:00:00Z' };
  const owner = { memberId: 'ravi', isOwner: true };
  const herself = { memberId: 'asha', isOwner: false };

  it('RC-I12: is made from the audit row, and names who and when', () => {
    expect(recoveryNotices([use], owner, new Set(), now)).toEqual([
      { id: '1', memberId: 'asha', at: '2026-12-22T10:00:00Z', mine: false, dismissible: true },
    ]);
  });

  it('RC-I10: cannot be dismissed by the person it is about, even when that person is an owner', () => {
    expect(recoveryNotices([use], herself, new Set(), now)[0]).toMatchObject({ mine: true, dismissible: false });
    expect(recoveryNotices([use], { memberId: 'asha', isOwner: true }, new Set(), now)[0]).toMatchObject({ dismissible: false });
  });

  it('RC-I10: stays for the person it is about even if this device remembers it as dismissed', () => {
    expect(recoveryNotices([use], herself, new Set(['1']), now)).toHaveLength(1);
  });

  it('goes when an owner who is not the subject dismisses it', () => {
    expect(recoveryNotices([use], owner, new Set(['1']), now)).toEqual([]);
  });

  it('lapses after seven days', () => {
    expect(RECOVERY_NOTICE_DAYS).toBe(7);
    const old = { ...use, at: '2026-12-15T11:59:00Z' };
    const recent = { ...use, at: '2026-12-15T12:01:00Z' };
    expect(recoveryNotices([old], herself, new Set(), now)).toEqual([]);
    expect(recoveryNotices([recent], herself, new Set(), now)).toHaveLength(1);
  });

  it('treats every row as the reader’s own where the reader is not told their member id, since the audit policy hands them no other', () => {
    expect(recoveryNotices([use], { memberId: null, isOwner: false }, new Set(['1']), now)[0]).toMatchObject({ mine: true, dismissible: false });
  });

  it('is shown to nobody who is neither the subject nor an owner', () => {
    expect(recoveryNotices([use], { memberId: 'meera', isOwner: false }, new Set(), now)).toEqual([]);
  });
});
