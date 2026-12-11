/**
 * What a person has put off on the To fix list (docs/roadmap.md slice 4.8).
 *
 * One column on the person's own `user_account` row, read and written through the row policy that already lets them see and change their own
 * row and nobody else's. A preference about what to look at: nothing is hidden from anyone and no figure depends on it.
 */

import { readSnoozes } from '../domain/toFix.ts';
import { supabase } from './client.ts';

/** The caller's snoozes: item key to the time it is put off until. A failed read is an error, not an empty list. */
export async function listFixSnoozes(): Promise<Record<string, string>> {
  const { data, error } = await supabase().from('user_account').select('fix_snoozes');
  if (error !== null) throw new Error(error.message);
  const only = data.length === 1 ? data[0] : undefined;
  return readSnoozes(only?.fix_snoozes);
}

/** Replaces the caller's snoozes with `snoozes`. The row policy decides whose row; the column grant decides that nothing else on it can change. */
export async function saveFixSnoozes(snoozes: Readonly<Record<string, string>>): Promise<void> {
  const client = supabase();
  const { data: user, error: userError } = await client.auth.getUser();
  if (userError !== null || user.user === null) throw new Error('Could not tell who is signed in. Sign in again.');
  const { error } = await client.from('user_account').update({ fix_snoozes: snoozes }).eq('auth_user_id', user.user.id);
  if (error !== null) throw new Error(error.message);
}
