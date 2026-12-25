/**
 * Recovery codes (docs/design/recovery.md, slice 4.6 A): the calls the screens make, and the only place that makes them.
 *
 * Four things. A person's own codes as rows without the hash (the column grant allows nothing else). Making a set and retiring what is left of one,
 * both database functions that need the second factor in the session. And using a code, which is the edge function `recover-sign-in`: it is called with
 * the session the person has (password only, the authenticator lost) and the code, and it names no account, because the session is what says whose
 * authenticator is removed.
 *
 * A code is returned once, by `makeRecoveryCodes`, and is not kept anywhere by this layer.
 */

import type { RecoveryCodeRow } from '../domain/recoveryCode.ts';
import { supabase } from './client.ts';

/** What the table returns, by the names it has. Read by name, never `select *`: the hash is not grantable. */
export interface RecoveryCodeRecord {
  readonly id: unknown;
  readonly created_at: unknown;
  readonly used_at: unknown;
  readonly retired_at: unknown;
}

/** A database row as the domain sees it; a row that is not a row is refused rather than guessed at. */
export function recoveryRowFrom(record: RecoveryCodeRecord): RecoveryCodeRow {
  if (typeof record.id !== 'string' || typeof record.created_at !== 'string') {
    throw new Error('A recovery code could not be read.');
  }
  return {
    id: record.id,
    createdAt: record.created_at,
    usedAt: typeof record.used_at === 'string' ? record.used_at : null,
    retiredAt: typeof record.retired_at === 'string' ? record.retired_at : null,
  };
}

/** The caller's own codes, newest first, without their hashes. */
export async function listRecoveryCodes(): Promise<readonly RecoveryCodeRow[]> {
  const { data, error } = await supabase()
    .from('recovery_code')
    .select('id, created_at, used_at, retired_at')
    .order('created_at', { ascending: false });
  if (error !== null) throw new Error(error.message);
  return data.map(recoveryRowFrom);
}

/**
 * Ten new codes, once. Whatever was left of the last set is retired in the same transaction. Needs the second factor in the session: a person asks
 * for a fresh authenticator code first, as the statement import does.
 */
export async function makeRecoveryCodes(): Promise<readonly string[]> {
  const { data, error } = await supabase().rpc('generate_recovery_codes');
  if (error !== null) throw new Error(error.message);
  if (!Array.isArray(data) || data.length === 0 || data.some((c) => typeof c !== 'string')) {
    throw new Error('The recovery codes could not be made. Try again.');
  }
  return data as string[];
}

/** Retires what is left of the caller's set, for leaving the codes screen without ticking that they are kept. Returns how many. */
export async function retireRecoveryCodes(): Promise<number> {
  const { data, error } = await supabase().rpc('retire_recovery_codes');
  if (error !== null) throw new Error(error.message);
  return typeof data === 'number' ? data : 0;
}

/** A code the function refused: what to say, how many tries are left before the lock, and when the lock ends. */
export class RecoveryRefused extends Error {
  readonly remaining: number | null;
  readonly until: string | null;
  constructor(message: string, remaining: number | null, until: string | null) {
    super(message);
    this.name = 'RecoveryRefused';
    this.remaining = remaining;
    this.until = until;
  }
}

/** The function's refusal, read from its body; null for a body that is not one. */
export function refusalFrom(body: unknown): RecoveryRefused | null {
  if (typeof body !== 'object' || body === null) return null;
  const { error, remaining, until } = body as { error?: unknown; remaining?: unknown; until?: unknown };
  if (typeof error !== 'string' || error === '') return null;
  return new RecoveryRefused(error, typeof remaining === 'number' ? remaining : null, typeof until === 'string' ? until : null);
}

/**
 * Use a recovery code in place of the authenticator, for the person signed in with a password and nothing more. On success their authenticators are
 * gone and the next step is enrolling a new one, which is what signing in does for anybody with none; how many codes are left comes back, since the
 * session is at the first level and cannot read the table itself. A refusal is a `RecoveryRefused`, with the tries left or the time the pause ends.
 */
export async function spendRecoveryCode(code: string): Promise<{ readonly left: number }> {
  const { data, error } = await supabase().functions.invoke<{ ok?: boolean; left?: number; error?: string }>('recover-sign-in', { body: { code } });

  if (error !== null) {
    const context: unknown = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const refusal = refusalFrom(await context.json().catch(() => null));
      if (refusal !== null) throw refusal;
    }
    throw new Error('Could not use that code. Check it and try again.');
  }
  if (data?.ok !== true || typeof data.left !== 'number') {
    throw refusalFrom(data) ?? new Error('Could not use that code.');
  }
  return { left: data.left };
}

/** One use of a code, as the audit log records it (RC-I12). Only the person it is about and the household's owners are given the row. */
export async function listRecoveryUses(
  householdId: string,
  since: string,
): Promise<readonly { readonly id: string; readonly memberId: string; readonly at: string }[]> {
  const { data, error } = await supabase()
    .from('audit_log')
    .select('id, at, member_id')
    .eq('household_id', householdId)
    .eq('entity', 'recovery_event')
    .eq('after->>event', 'recovery_code_used')
    .gte('at', since)
    .order('at', { ascending: false });
  if (error !== null) throw new Error(error.message);
  return (data as { id: unknown; at: unknown; member_id: unknown }[]).flatMap((row) =>
    typeof row.at === 'string' && typeof row.member_id === 'string' ? [{ id: String(row.id), memberId: row.member_id, at: row.at }] : [],
  );
}
