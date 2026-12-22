/**
 * Recovery codes (docs/design/recovery.md, slice 4.6 A).
 *
 * What a person sees and types: the shape of a code, how typing becomes one, and what a person's rows say about how many are left. Pure: the
 * date is passed in. A code is made, hashed and checked in the database and nowhere else, so nothing here can make or check one: it can only say
 * whether something has the right shape to be worth sending. The shape check is not a security control; the database refuses a wrong code the
 * same way whatever its shape.
 */

/** The invite alphabet: Crockford-style base32 with no I, L, O or U, so nothing is misread aloud or mistyped. */
export const RECOVERY_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Ten codes to a set (decision 1). */
export const RECOVERY_CODE_COUNT = 10;

/** After a year, Profile asks whether to make a new set (decision 5). Codes themselves do not expire. */
export const RECOVERY_REMINDER_DAYS = 365;

/** Ten characters, as the database stores and checks them: no hyphen, upper case. */
const SHAPE = /^[0-9A-HJKMNP-TV-Z]{10}$/;

export function isRecoveryCodeShape(text: string): boolean {
  return SHAPE.test(text);
}

/** Two groups of five, as written on paper. Anything that is not ten characters is returned as it was. */
export function formatRecoveryCode(code: string): string {
  return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}

/**
 * What a person typed, as the database expects it: upper case, and every character that is not a letter or a digit dropped (the hyphen, a
 * space, an underscore, a typographic dash). A character that is in the alphabet's missing four is NOT corrected to its look-alike: guessing
 * which one was meant would make a wrong code look right, and the shape check refuses it instead.
 */
export function normaliseRecoveryCode(typed: string): string {
  return typed.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** A person's own row, without the hash: what the table lets a client read of it. */
export interface RecoveryCodeRow {
  readonly id: string;
  readonly createdAt: string;
  readonly usedAt: string | null;
  readonly retiredAt: string | null;
}

/** The codes that can still be used. */
export function recoveryCodesLeft(rows: readonly RecoveryCodeRow[]): number {
  return rows.filter((r) => r.usedAt === null && r.retiredAt === null).length;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether Profile should ask if it is time for a new set: the newest set was made a year or more ago and still has a code in it. A person with
 * no set, or whose newest set is all gone, is not reminded to renew: they have something else to be asked, which is to make one.
 */
export function recoveryReminderDue(rows: readonly RecoveryCodeRow[], now: Date): boolean {
  const newest = rows.reduce<string | null>((latest, r) => (latest === null || r.createdAt > latest ? r.createdAt : latest), null);
  if (newest === null) return false;
  const inNewestSet = rows.filter((r) => r.createdAt === newest);
  if (!inNewestSet.some((r) => r.usedAt === null && r.retiredAt === null)) return false;
  return now.getTime() - Date.parse(newest) >= RECOVERY_REMINDER_DAYS * DAY_MS;
}
