/**
 * What this device remembers for the recovery screens, and nothing else. No code is ever kept here or anywhere in the browser.
 *
 * Every call is guarded: a private window or blocked storage must cost a reminder, never a sign-in.
 */

const PASSED = 'famfinast:second-factor-just-passed';
const UNCONFIRMED = 'famfinast:recovery-unconfirmed';
const ACCEPTED = 'famfinast:recovery-accepted';
const DISMISSED = 'famfinast:recovery-notices-dismissed';
const REMINDED = 'famfinast:recovery-reminder-dismissed';

function read(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

function write(store: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    // Storage blocked: see above.
  }
}

const tab = (): Storage => sessionStorage;
const device = (): Storage => localStorage;

/** Set just before the authenticator code is checked, since the app redraws as soon as it is accepted; cleared again if it is not. */
export function markSecondFactorPassed(passed: boolean): void {
  write(tab, PASSED, passed ? '1' : null);
}

export function secondFactorJustPassed(): boolean {
  return read(tab, PASSED) === '1';
}

/**
 * A set of codes was shown to this account on this device and "I have kept these" has not been ticked. It names the account, so another is not asked,
 * and the set by when it was made, so that only that set is ever replaced on the strength of it.
 */
export function markUnconfirmed(email: string | null, madeAt: string): void {
  write(device, UNCONFIRMED, JSON.stringify({ email: email ?? '', madeAt }));
}

export function clearUnconfirmed(): void {
  write(device, UNCONFIRMED, null);
}

/** When the set this account owes a tick for on this device was made, or null. */
export function unconfirmedSet(email: string | null): string | null {
  try {
    const mark: unknown = JSON.parse(read(device, UNCONFIRMED) ?? 'null');
    if (typeof mark !== 'object' || mark === null) return null;
    const { email: who, madeAt } = mark as { email?: unknown; madeAt?: unknown };
    return who === (email ?? '') && typeof madeAt === 'string' ? madeAt : null;
  } catch {
    return null;
  }
}

/** A recovery code has just been accepted, and this many are left: what the "Code accepted" screen is drawn from, across a redraw or a reload. */
export function markCodeAccepted(left: number | null): void {
  write(tab, ACCEPTED, left === null ? null : String(left));
}

export function codeAcceptedLeft(): number | null {
  const value = read(tab, ACCEPTED);
  if (value === null) return null;
  const left = Number(value);
  return Number.isInteger(left) && left >= 0 ? left : null;
}

/** The notices an owner has dismissed on this device. */
export function dismissedNotices(): ReadonlySet<string> {
  try {
    const list: unknown = JSON.parse(read(device, DISMISSED) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function dismissNotice(id: string): void {
  write(device, DISMISSED, JSON.stringify([...dismissedNotices(), id].slice(-50)));
}

/** The yearly "make new codes" reminder, dismissed for the set it was about (decision 5). */
export function reminderDismissedFor(madeAt: string): boolean {
  return read(device, REMINDED) === madeAt;
}

export function dismissReminder(madeAt: string): void {
  write(device, REMINDED, madeAt);
}
