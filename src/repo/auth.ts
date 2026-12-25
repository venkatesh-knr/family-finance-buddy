/**
 * Authentication, behind the same boundary as the data.
 *
 * Password plus an authenticator-app code, for every account, whatever the
 * role. There is no sign-up function in this module and no registration route
 * in the app: accounts come into existence only by an owner issuing an invite,
 * and the backend has public sign-up disabled besides.
 *
 * No SMS, ever — SIM-swap is a live attack and the method is deprecated as an
 * authenticator. No federated sign-in either; see docs/blueprint.md §15.
 *
 * Callers see the `AuthStage` union and nothing from a Supabase library.
 */

import { svgMarkupFromQr } from '../lib/qr.ts';
import { describeMfaFailure, describeSignOutOthersFailure } from './authErrors.ts';
import { supabase } from './client.ts';

export type AuthStage =
  /** No session. Show the password form. */
  | 'signed-out'
  /** Signed in with a password, but no authenticator app enrolled yet. */
  | 'needs-totp-enrolment'
  /** Enrolled, but this session has not presented a code yet. */
  | 'needs-totp-code'
  /** Password and code both satisfied. */
  | 'signed-in';

export interface AuthState {
  readonly stage: AuthStage;
  readonly email: string | null;
}

export interface TotpEnrolment {
  readonly factorId: string;
  /**
   * The QR code as SVG markup, for scanning from another device; null when the server
   * sent something that is not a plain SVG, in which case the secret below is the way in.
   */
  readonly qrCodeSvg: string | null;
  /** The same secret as text, for someone typing or pasting it. */
  readonly secret: string;
  /**
   * The otpauth:// URI the QR encodes.
   *
   * The QR is useless when the authenticator is on the same device as the
   * screen — a phone cannot photograph itself. Opening this link hands the
   * secret straight to the authenticator app instead, which is the ordinary
   * case for anyone setting this up on their own phone.
   */
  readonly uri: string;
}

const SIGNED_OUT: AuthState = { stage: 'signed-out', email: null };

/**
 * Where this session stands.
 *
 * The important case is the middle one: a valid password session with no second
 * factor is not a signed-in session. The database agrees — a restrictive policy
 * requires assurance level aal2 before any household row is readable — so this
 * is a considered UI, not the security boundary.
 */
export async function currentAuthState(): Promise<AuthState> {
  const client = supabase();

  const { data: sessionData } = await client.auth.getSession();
  const session = sessionData.session;
  if (session === null) return SIGNED_OUT;

  const email = session.user.email ?? null;

  const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError !== null) throw new Error(assuranceError.message);

  // nextLevel is aal2 only when a verified factor exists on the account.
  if (assurance.nextLevel !== 'aal2') {
    return { stage: 'needs-totp-enrolment', email };
  }

  if (assurance.currentLevel !== 'aal2') {
    return { stage: 'needs-totp-code', email };
  }

  return { stage: 'signed-in', email };
}

export function subscribeToAuth(onChange: () => void): () => void {
  const client = supabase();
  const { data } = client.auth.onAuthStateChange(() => {
    onChange();
  });
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const client = supabase();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error !== null) {
    // Deliberately not distinguishing "no such account" from "wrong password":
    // there is no public sign-up here, so the set of valid addresses is not
    // something a login form should help anyone enumerate.
    throw new Error('That email and password did not match.');
  }
}

/** Where the id of a started-but-unfinished enrolment is kept. See below. */
const PENDING_FACTOR = 'finance-buddy:pending-totp-factor';

/** Dedupes concurrent calls, which StrictMode's double-invoked effect produces. */
let enrolmentInFlight: Promise<TotpEnrolment> | null = null;

function rememberPendingFactor(factorId: string): void {
  try {
    sessionStorage.setItem(PENDING_FACTOR, factorId);
  } catch {
    // Private window, or storage blocked. Worst case an unverified factor is
    // left behind, which is inert.
  }
}

function forgetPendingFactor(): void {
  try {
    sessionStorage.removeItem(PENDING_FACTOR);
  } catch {
    // Nothing to do; see above.
  }
}

/**
 * Discard the factor a previous attempt started.
 *
 * This cannot be done by listing. `listFactors` builds its answer from the user
 * object, and GoTrue omits unverified factors there — so an abandoned enrolment
 * is invisible to the API that would otherwise clean it up. Remembering the id
 * ourselves is the only way to find it again.
 */
async function discardPendingFactor(): Promise<void> {
  const client = supabase();

  let pending: string | null = null;
  try {
    pending = sessionStorage.getItem(PENDING_FACTOR);
  } catch {
    pending = null;
  }

  if (pending !== null && pending !== '') {
    // Already gone, or never existed: either way there is nothing to report.
    await client.auth.mfa.unenroll({ factorId: pending });
    forgetPendingFactor();
  }

  // Best effort on anything the API *will* admit to.
  const { data: factors } = await client.auth.mfa.listFactors();
  for (const factor of factors?.all ?? []) {
    if (factor.factor_type === 'totp' && factor.status === 'unverified') {
      await client.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
}

/**
 * Begin enrolling an authenticator app.
 *
 * No friendlyName is sent, deliberately. GoTrue rejects a second factor bearing
 * a name the user already has (mfa_factor_name_conflict), and since an
 * abandoned unverified factor cannot be listed, a fixed name turns one failed
 * attempt into a permanent lockout — every retry collides with the wreckage of
 * the first. The name has no purpose here anyway: what the authenticator app
 * displays comes from the issuer and the account, not from this field.
 */
export async function beginTotpEnrolment(): Promise<TotpEnrolment> {
  if (enrolmentInFlight !== null) return enrolmentInFlight;

  enrolmentInFlight = (async (): Promise<TotpEnrolment> => {
    const client = supabase();

    await discardPendingFactor();

    const { data, error } = await client.auth.mfa.enroll({
      factorType: 'totp',
      // What the authenticator app shows beside the code.
      // The app's name, like everywhere else a person reads it. An authenticator
      // app lists this beside the code, and a name nobody recognises is a
      // name nobody dares delete when they are tidying up.
      // It is only the label in the otpauth link. A code is checked against the
      // secret and the factor id, so an authenticator enrolled under the old
      // name ("Family Finance Buddy") keeps working. Only new enrolments carry
      // the new label; an old entry can be renamed in the person's own app.
      issuer: 'famfinast',
    });
    if (error !== null) throw describeAuthError('starting enrolment', error);

    rememberPendingFactor(data.id);

    return {
      factorId: data.id,
      // A data URI, not markup: see lib/qr.ts for why it is converted here and not drawn as an image.
      qrCodeSvg: svgMarkupFromQr(data.totp.qr_code),
      secret: data.totp.secret,
      uri: data.totp.uri,
    };
  })();

  try {
    return await enrolmentInFlight;
  } finally {
    enrolmentInFlight = null;
  }
}

/**
 * Present a six-digit code — to finish enrolment, or to raise an existing
 * session to aal2. Both are the same call.
 */
export async function verifyTotpCode(code: string, factorId?: string): Promise<void> {
  const client = supabase();

  let targetFactorId = factorId;
  if (targetFactorId === undefined) {
    const { data: factors, error: listError } = await client.auth.mfa.listFactors();
    if (listError !== null) throw new Error(describeMfaFailure(listError));
    const verified = factors.totp[0];
    if (verified === undefined) {
      throw new Error('No authenticator app is enrolled on this account.');
    }
    targetFactorId = verified.id;
  }

  const { error } = await client.auth.mfa.challengeAndVerify({
    factorId: targetFactorId,
    code: code.trim(),
  });
  if (error !== null) {
    // Said as what it was. One sentence for every cause sent a person round fetching fresh
    // codes when the session had simply gone stale: see authErrors.ts.
    throw new Error(describeMfaFailure(error));
  }

  forgetPendingFactor();

  // Record the enrolment on our own row. Only these two columns are grantable
  // to the account itself, so this cannot become a way to edit anything else.
  const { data: user } = await client.auth.getUser();
  if (user.user !== null) {
    await client
      .from('user_account')
      .update({ mfa_enrolled: true, last_seen_at: new Date().toISOString() })
      .eq('auth_user_id', user.user.id);
  }
}

/**
 * Change the signed-in person's password.
 *
 * The session is already two-factor (that is how anybody gets to this screen), so this is a change made by
 * someone who has just proved who they are twice. The server applies its own password rules and the message it
 * refuses with is passed on. Nothing here keeps the password.
 */
export async function changePassword(newPassword: string): Promise<void> {
  const { error } = await supabase().auth.updateUser({ password: newPassword });
  if (error !== null) throw new Error(error.message);
}

export interface TotpStatus {
  /** Whether a verified authenticator is enrolled. Signing in requires one, so this is true for anyone signed in. */
  readonly enrolled: boolean;
  /** When it was set up, if the provider says. */
  readonly since: string | null;
}

/** What the second factor looks like to the person who has it. Read only: nothing here enrols, removes or changes one. */
export async function totpStatus(): Promise<TotpStatus> {
  const { data, error } = await supabase().auth.mfa.listFactors();
  if (error !== null) throw new Error(error.message);
  const factor = data.totp[0];
  return { enrolled: factor !== undefined, since: factor?.created_at ?? null };
}

/**
 * Read the session again from the server, after something outside this browser has changed the account: a recovery code having removed the
 * authenticator. If the session is no longer good the person is signed out, and signing in with the password leads to the same place.
 */
export async function refreshSignIn(): Promise<void> {
  const client = supabase();
  const { error } = await client.auth.refreshSession();
  if (error !== null) await client.auth.signOut({ scope: 'local' });
}

/**
 * Ends every other session and leaves this one (docs/design/recovery.md, Sign out of all other devices). The auth client treats a sign-out of
 * others that was refused for a dead session as done, so the session is proved good first: that is a failure here, never a silent success.
 */
export async function signOutOtherDevices(): Promise<void> {
  const client = supabase();
  const { error: dead } = await client.auth.getUser();
  // A session the server no longer knows is a timed-out sign-in, whatever status it was refused with.
  if (dead !== null) throw new Error(describeSignOutOthersFailure(dead.status === 0 || dead.name === 'AuthRetryableFetchError' ? dead : { message: dead.message, status: 401 }));
  const { error } = await client.auth.signOut({ scope: 'others' });
  if (error !== null) throw new Error(describeSignOutOthersFailure(error));
}

export async function signOut(): Promise<void> {
  const client = supabase();
  const { error } = await client.auth.signOut();
  if (error !== null) throw new Error(error.message);
}

interface AuthErrorish {
  readonly message: string;
  readonly status?: number | undefined;
  readonly code?: string | undefined;
}

/**
 * Auth errors reach the screen with their status and code attached.
 *
 * GoTrue's `unexpected_failure` is a bare 500 whose message says only "check
 * server logs", which is unactionable from the browser. The code and status are
 * what distinguish a disabled feature (422 mfa_enroll_disabled) from a real
 * server fault, so they belong in front of whoever is looking at the screen.
 */
function describeAuthError(doing: string, error: AuthErrorish): Error {
  const parts: string[] = [];
  if (error.status !== undefined) parts.push(`HTTP ${String(error.status)}`);
  if (error.code !== undefined && error.code !== '') parts.push(error.code);
  const detail = parts.length === 0 ? '' : ` [${parts.join(' · ')}]`;
  return new Error(`Failed while ${doing}: ${error.message}${detail}`);
}
