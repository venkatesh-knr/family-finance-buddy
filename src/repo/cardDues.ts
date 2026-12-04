/**
 * The payments the household's card statements ask for (`supabase/migrations/20261204120000_card_payment_due.sql`; docs/design/calendar.md section 9, question 5).
 *
 * One row per card and statement date, written by the statement import and read for the Calendar. Row-level security decides what comes back: it follows the card, so an owner and a
 * partner read the household's, a contributor their own cards', a viewer none. Which statement is the latest, and what a passed due is called, is the calendar's rule and is not here.
 */

import { supabase } from './client.ts';
import { asLedgerError } from './ledgerErrors.ts';
import { toCardPaymentDue } from './ledgerMapping.ts';
import type { CardPaymentDue, Uuid } from './types.ts';

const COLUMNS = 'id, household_id, account_id, statement_on, due_on, amount_minor::text, currency';

/** Every payment due the caller may read, latest statement first. */
export async function listCardDues(householdId: Uuid): Promise<readonly CardPaymentDue[]> {
  const { data, error } = await supabase().from('card_payment_due').select(COLUMNS).eq('household_id', householdId).order('statement_on', { ascending: false });
  if (error !== null) throw asLedgerError(error);
  return (data ?? []).map(toCardPaymentDue);
}
