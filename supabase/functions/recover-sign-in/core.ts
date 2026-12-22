/**
 * recover-sign-in, the decision (docs/design/recovery.md, slice 4.6 A).
 *
 * Kept apart from `index.ts` so that it can be tested without Deno and without a network: everything it touches comes in as `deps`, and it imports
 * nothing. `index.ts` is the thin part that wires those to Supabase and the secret key.
 *
 * What it does: a person who has signed in with their password and has lost their authenticator sends one recovery code; if the database says it is
 * good, their authenticators are removed so that they can enrol a new one. Three rules are held here and tested:
 *
 *   - Whose authenticator is removed is read from the caller's session token and from nowhere else (RC-I2). The body is read for `code` and for
 *     nothing: an `email`, a `userId` or an `account` in it is ignored, not honoured and not an error.
 *   - Without a session there is nothing to do, and nothing is checked or spent (RC-I1).
 *   - Authenticators are removed only after the database has spent a code, and never on any other answer. The count of wrong codes and the lock are the
 *     database's (RC-I6), so there is no second counter here to disagree with it.
 */

export interface Deps {
  /** The user a session token belongs to, or null for a token that is not a live session. */
  readonly userFromToken: (token: string) => Promise<{ readonly id: string } | null>;
  /** The database function `spend_recovery_code`, as it answers; null if it could not be asked. */
  readonly spend: (authUserId: string, code: string) => Promise<Verdict | null>;
  /** The ids of the user's authenticators, or null if they could not be listed. */
  readonly factorIds: (authUserId: string) => Promise<readonly string[] | null>;
  /** Removes one authenticator; false if it could not. */
  readonly deleteFactor: (authUserId: string, factorId: string) => Promise<boolean>;
}

/** What the database says of a code: how many are left once it is spent, how many tries remain before the lock, or when the lock ends. */
export type Verdict =
  | { readonly result: 'ok'; readonly left: number }
  | { readonly result: 'invalid'; readonly remaining: number }
  | { readonly result: 'locked'; readonly until: string };

export interface Outcome {
  readonly status: number;
  readonly body:
    | { readonly ok: true; readonly left: number }
    | { readonly error: string; readonly remaining?: number; readonly until?: string };
}

const MAX_CODE_LENGTH = 64;

export const MESSAGES = {
  noSession: 'Sign in with your password first, then use a recovery code.',
  notConfigured: 'This is not configured yet. Tell whoever set it up.',
  badRequest: 'Expected a recovery code.',
  invalid: 'That code is not right. Check it, or try another from your paper.',
  locked: 'Too many wrong codes. Recovery is paused for an hour. Try again then.',
  couldNotCheck: 'Could not check that code. Try again shortly.',
  couldNotRemove:
    'That code was accepted, but your authenticator could not be removed. Use another code. If that fails too, ask an owner of your household for help.',
} as const;

function bearer(authorization: string | null): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? '');
  return match === null ? null : (match[1] ?? null);
}

export async function recoverSignIn(
  input: { readonly authorization: string | null; readonly body: unknown },
  deps: Deps,
): Promise<Outcome> {
  const token = bearer(input.authorization);
  if (token === null) return { status: 401, body: { error: MESSAGES.noSession } };

  const user = await deps.userFromToken(token);
  if (user === null) return { status: 401, body: { error: MESSAGES.noSession } };

  // Read for `code` and nothing else. Whatever else the body says about who this is, it is not listened to.
  const code = typeof input.body === 'object' && input.body !== null ? (input.body as { code?: unknown }).code : undefined;
  if (typeof code !== 'string' || code.trim() === '' || code.length > MAX_CODE_LENGTH) {
    return { status: 400, body: { error: MESSAGES.badRequest } };
  }

  const verdict = await deps.spend(user.id, code);
  if (verdict === null) return { status: 500, body: { error: MESSAGES.couldNotCheck } };
  if (verdict.result === 'locked') return { status: 429, body: { error: MESSAGES.locked, until: verdict.until } };
  if (verdict.result !== 'ok') return { status: 400, body: { error: MESSAGES.invalid, remaining: verdict.remaining } };

  const factors = await deps.factorIds(user.id);
  if (factors === null) return { status: 500, body: { error: MESSAGES.couldNotRemove } };
  for (const factorId of factors) {
    if (!(await deps.deleteFactor(user.id, factorId))) return { status: 500, body: { error: MESSAGES.couldNotRemove } };
  }
  return { status: 200, body: { ok: true, left: verdict.left } };
}
