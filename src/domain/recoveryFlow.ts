/**
 * What the recovery screens decide (docs/design/recovery.md, slice 4.6 A): when to show a set of codes, what a refusal says, what the
 * downloaded file holds, and who is shown that a code was used. Pure: the date is passed in.
 */

import { formatRecoveryCode, isRecoveryCodeShape, normaliseRecoveryCode, type RecoveryCodeRow } from './recoveryCode.ts';

/**
 * Whether to put the codes screen in front of the app.
 *
 * `rows` is null when the person's codes could not be read, and then the answer is always no: a table that is not there yet, or a network that is,
 * must never be what keeps somebody out of their own records. Otherwise: a set that was shown here and never ticked as kept is replaced, while it is
 * still the newest set (a later one, made on another device, is left alone); and a person who has just given their authenticator code, with no code
 * left, is given a set. A session that was already open is otherwise left alone.
 */
export function shouldOfferRecoveryCodes(input: {
  /** When the set this device still owes a tick for was made, or null if it owes none. */
  readonly unconfirmedSet: string | null;
  readonly justPassedSecondFactor: boolean;
  readonly rows: readonly RecoveryCodeRow[] | null;
}): boolean {
  if (input.rows === null) return false;
  const newest = newestSet(input.rows);
  if (input.unconfirmedSet !== null && newest?.madeAt === input.unconfirmedSet) return true;
  return input.justPassedSecondFactor && (newest?.left ?? 0) === 0;
}

/** What a refused code says, with the tries left before the pause when the database gave them. */
export function triesLeftText(remaining: number | null): string {
  if (remaining === null) return 'That code is not right.';
  return `That code is not right. ${String(remaining)} more ${remaining === 1 ? 'try' : 'tries'}, then codes are paused for an hour.`;
}

/** Why what was typed cannot be a code, or null if it can. A code that cannot be right is not sent, so it costs none of the five tries. */
export function codeProblem(typed: string): string | null {
  const code = normaliseRecoveryCode(typed);
  if (code.length !== 10) return 'A recovery code is ten letters and numbers.';
  if (!isRecoveryCodeShape(code)) return 'Codes never use the letters I, L, O or U. Check your paper.';
  return null;
}

/**
 * The text of the downloaded file (decision 7). The codes, the day they were made, and two things to know about them. No email address and no name:
 * a file that is found should not say whose it is.
 */
export function recoveryFileText(codes: readonly string[], madeOn: string): string {
  return [
    'famfinast recovery codes',
    `Made ${madeOn}`,
    '',
    ...codes.map((code, i) => `${String(i + 1)}. ${formatRecoveryCode(code)}`),
    '',
    'Each code works once.',
    'Keep this somewhere other than your phone: print it and delete the file, or move it off the phone.',
    '',
  ].join('\n');
}

/** The newest set, as Profile states it. */
export interface RecoverySet {
  readonly left: number;
  readonly used: number;
  readonly total: number;
  readonly madeAt: string;
}

/** The set made last, or null for a person with none: a set retired without any of it being used is the same as not having one. */
export function newestSet(rows: readonly RecoveryCodeRow[]): RecoverySet | null {
  const madeAt = rows.reduce<string | null>((latest, r) => (latest === null || r.createdAt > latest ? r.createdAt : latest), null);
  if (madeAt === null) return null;
  const set = rows.filter((r) => r.createdAt === madeAt);
  const left = set.filter((r) => r.usedAt === null && r.retiredAt === null).length;
  const used = set.filter((r) => r.usedAt !== null).length;
  if (left === 0 && used === 0) return null;
  return { left, used, total: set.length, madeAt };
}

/** How long a notice that a code was used stays, if no owner dismisses it first. */
export const RECOVERY_NOTICE_DAYS = 7;

/** One use of a code, as its audit row records it (RC-I12): who it was for and when. No figure and never the code. */
export interface RecoveryUse {
  readonly id: string;
  readonly memberId: string;
  readonly at: string;
}

export interface RecoveryNotice extends RecoveryUse {
  /** It is about the person looking. */
  readonly mine: boolean;
  /** An owner who is not the subject may dismiss it; the subject may not (RC-I10). */
  readonly dismissible: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The notices to show this viewer: each use in the last seven days that is about them or that they, as an owner, are told of. A dismissal counts only
 * where the viewer may dismiss, so one remembered on a shared device never hides a notice from the person it is about.
 */
export function recoveryNotices(
  uses: readonly RecoveryUse[],
  /** `memberId` is null for a reader whose screen does not know it. The audit policy hands a reader who is not an owner their own rows and no other. */
  viewer: { readonly memberId: string | null; readonly isOwner: boolean },
  dismissed: ReadonlySet<string>,
  now: Date,
): readonly RecoveryNotice[] {
  return uses.flatMap((use) => {
    if (now.getTime() - Date.parse(use.at) >= RECOVERY_NOTICE_DAYS * DAY_MS) return [];
    const mine = use.memberId === viewer.memberId || (viewer.memberId === null && !viewer.isOwner);
    if (!mine && !viewer.isOwner) return [];
    const dismissible = viewer.isOwner && !mine;
    if (dismissible && dismissed.has(use.id)) return [];
    return [{ ...use, mine, dismissible }];
  });
}
