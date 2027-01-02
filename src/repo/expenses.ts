/**
 * The expense repository. Two methods, and a change signal.
 *
 *   listExpenses()  — everything one screen load needs
 *   addExpense()    — one spend, in
 *
 * Both go through here and nowhere else, and nothing a Supabase library defines
 * crosses back out: callers get the domain types from ./types.ts.
 *
 * Note what is absent. There is no householdId parameter on listExpenses,
 * because the caller does not get to choose — row-level security scopes the
 * read to the households the caller actually belongs to. The client asking for
 * "all expenses" and receiving only its own household's is the policy layer
 * doing its job, visible in the shape of the API.
 */

import type { RealtimeChannel } from '@supabase/supabase-js';
import { istCalendarDate, type IsoDate } from '../lib/dates.ts';
import { MalformedRowError, requireRecord, requireString, toBigIntExact } from '../lib/guards.ts';
import { money, type Money } from '../lib/money.ts';
import { supabase } from './client.ts';
import { currentAccountId } from './account.ts';
import { toExpense, toExpenseCategory, toHousehold, toMember, toRole } from './mapping.ts';
import {
  NoHouseholdError,
  type Expense,
  type ExpenseListing,
  type Member,
  type NewExpense,
  type PersonalSpend,
  type Uuid,
  type Visibility,
} from './types.ts';

/** Roles that may record anything. A viewer may not, and the database agrees. */
const CAN_WRITE: readonly string[] = ['owner', 'partner', 'contributor'];

/**
 * How many entries a listing holds. A screen that adds the listing up is adding up at most this many, so when a
 * listing comes back this full it has to say its total may be short (a month or a year can hold more).
 */
export const EXPENSE_LISTING_LIMIT = 50;

/**
 * The most recent spends for the household the caller belongs to, newest first,
 * together with the household, the members and who the caller is within it.
 */
export async function listExpenses(
  options: { limit?: number; householdId?: Uuid } = {},
): Promise<ExpenseListing> {
  const client = supabase();
  const limit = options.limit ?? EXPENSE_LISTING_LIMIT;

  const { data: user, error: userError } = await client.auth.getUser();
  if (userError !== null) throw asRepositoryError(userError);
  if (user.user === null) throw new Error('Not signed in.');

  // Membership resolves identity to a household. RLS does NOT restrict this to the
  // caller's own rows: it returns every live membership in the caller's households,
  // on purpose, so it is filtered to the caller's account here (see account.ts).
  //
  // householdId narrows to one of them. It is a view, not an access decision:
  // asking for a household you do not belong to returns nothing, because the
  // policies decide that and this parameter cannot widen them. Omitted, the
  // oldest membership wins — stable, and the sensible default before anyone
  // has chosen.
  const accountId = await currentAccountId();
  let membershipQuery = client
    .from('membership')
    .select('id, role, member_id, user_account_id, household:household_id (*)')
    .eq('user_account_id', accountId)
    .is('revoked_at', null)
    .order('created_at', { ascending: true });

  if (options.householdId !== undefined) {
    membershipQuery = membershipQuery.eq('household_id', options.householdId);
  }

  const membershipResult = await membershipQuery.limit(1);

  if (membershipResult.error !== null) throw asRepositoryError(membershipResult.error);

  const membership = membershipResult.data[0];
  if (membership === undefined) throw new NoHouseholdError();

  const household = toHousehold(membership.household);
  const role = toRole(membership.role);

  const membersResult = await client
    .from('member')
    .select('id, display_name, colour, status')
    .eq('household_id', household.id)
    .order('display_name', { ascending: true });

  if (membersResult.error !== null) throw asRepositoryError(membersResult.error);

  // Roles come from membership rather than member: a member is a person in a
  // household, a membership is their access to it, and the two are separate on
  // purpose. Reading them is allowed — "Who else is in this household, and in
  // what role" is what that select policy exists for.
  const rolesResult = await client
    .from('membership')
    .select('member_id, role')
    .eq('household_id', household.id)
    .is('revoked_at', null);

  if (rolesResult.error !== null) throw asRepositoryError(rolesResult.error);

  const roleByMember = new Map(
    rolesResult.data.map((row) => [String(row.member_id), toRole(row.role)] as const),
  );

  const members: Member[] = membersResult.data.map((row) => {
    const member = toMember(row);
    return { ...member, role: roleByMember.get(member.id) ?? null };
  });
  const membersById = new Map(members.map((member) => [member.id, member]));

  // Scoped to the household in view, not merely to what the policies allow.
  //
  // Row-level security keeps other people's households out; it does not keep
  // your own second household out, because you are entitled to both. Without
  // this filter, belonging to the demo and the real household would show one
  // ledger containing both — and "nothing crosses between households, not a
  // transaction, not an aggregate" (§423) is the rule that would break.
  const expensesResult = await client
    .from('expense_txn')
    // amount_minor::text — a bigint over 2^53 would otherwise arrive as a
    // lossy double. See the note in holdings.ts.
    .select('id, household_id, member_id, category_id, txn_date, amount_minor::text, currency, payee, method, note, voided_at, visibility, captured_via, account_id')
    .eq('household_id', household.id)
    .order('txn_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (expensesResult.error !== null) throw asRepositoryError(expensesResult.error);

  const expenses: Expense[] = expensesResult.data.map((row) => toExpense(row, membersById));

  // Active categories only: an archived one stays on its historical rows but
  // leaves the picker, which is what archiving is for.
  const categoriesResult = await client
    .from('expense_category')
    .select('id, name, nature, parent_id, is_essential, sort_order, status')
    .eq('household_id', household.id)
    .eq('status', 'active')
    .order('sort_order', { ascending: true });

  if (categoriesResult.error !== null) throw asRepositoryError(categoriesResult.error);

  return {
    household,
    viewer: {
      accountId: String(membership.user_account_id),
      memberId: String(membership.member_id),
      role,
      canRecord: CAN_WRITE.includes(role),
      canFileForOthers: role === 'owner' || role === 'partner',
    },
    members,
    expenses,
    categories: categoriesResult.data.map(toExpenseCategory),
  };
}

/**
 * Every spend the caller can read between two dates, voided ones included, for the totals.
 *
 * `listExpenses` holds the most recent entries and no more, which is right for a list to read and wrong for a figure
 * to add up: a month or a year can hold more, and the total came out short by the older ones. This reads the whole
 * period. Row-level security decides what comes back, exactly as it does for the list: the household's shared
 * spending and the caller's own private entries, and nobody else's.
 *
 * Counted, not trusted: a page that comes back shorter than the number of rows there are is an error and not a
 * smaller total, the same refusal as `listOwnPrivateSpend`.
 */
export async function listExpensesBetween(options: {
  householdId: Uuid;
  from: IsoDate;
  to: IsoDate;
  members: readonly Member[];
}): Promise<readonly Expense[]> {
  const { data, error, count } = await supabase()
    .from('expense_txn')
    .select(
      'id, household_id, member_id, category_id, txn_date, amount_minor::text, currency, payee, method, note, voided_at, visibility, captured_via, account_id',
      { count: 'exact' },
    )
    .eq('household_id', options.householdId)
    .gte('txn_date', options.from)
    .lte('txn_date', options.to)
    .order('txn_date', { ascending: false })
    .limit(PERIOD_READ_LIMIT);

  if (error !== null) throw asRepositoryError(error);
  const rows = data ?? [];
  if (count !== null && rows.length < count) {
    throw new MalformedRowError('expense_txn', `returned ${String(rows.length)} of ${String(count)} entries`);
  }
  const membersById = new Map(options.members.map((member) => [member.id, member] as const));
  return rows.map((row: unknown) => toExpense(row, membersById));
}

/** The most entries one period is read with. A period with more is an error, not a quietly smaller total. */
const PERIOD_READ_LIMIT = 5000;

/**
 * File one spend.
 *
 * `created_by` is deliberately not sent: the column defaults to the caller's
 * own account and the insert policy checks it, so attribution is settled by the
 * database rather than asserted by the client.
 */
export async function addExpense(expense: NewExpense): Promise<Expense> {
  const client = supabase();

  if (expense.amount.minor <= 0n) {
    throw new Error('An expense is a positive amount.');
  }

  const result = await client
    .from('expense_txn')
    .insert({
      household_id: expense.householdId,
      member_id: expense.memberId,
      category_id: expense.categoryId ?? null,
      txn_date: expense.date,
      // The bigint becomes a decimal string, never a float, on the way out.
      amount_minor: expense.amount.minor.toString(),
      currency: expense.amount.currency,
      payee: expense.payee ?? null,
      method: expense.method ?? null,
      note: expense.note ?? null,
      // Sent explicitly rather than left to the column default, so what the
      // person ticked is what the row says — a default is the right value in
      // the schema and the wrong thing to rely on at a seam.
      visibility: expense.visibility ?? 'household',
    })
    .select('id, household_id, member_id, category_id, txn_date, amount_minor::text, currency, payee, method, note, voided_at, visibility, captured_via, account_id')
    .single();

  if (result.error !== null) throw asRepositoryError(result.error);

  const membersResult = await client
    .from('member')
    .select('id, display_name, colour, status')
    .eq('household_id', expense.householdId);

  if (membersResult.error !== null) throw asRepositoryError(membersResult.error);

  const membersById = new Map(membersResult.data.map((row) => {
    const member = toMember(row);
    return [member.id, member] as const;
  }));

  return toExpense(result.data, membersById);
}

/**
 * Live updates.
 *
 * The callback carries no data — only the news that something changed, at which
 * point the caller re-reads through `listExpenses`. That is on purpose: it
 * keeps those two methods the only path any expense data travels, so a payload
 * shape from the change stream can never become a second, untested mapping.
 *
 * The stream honours the same policies as any query, so a subscriber is only
 * ever told about rows they could already have read.
 */
export type LiveStatus = 'connecting' | 'live' | 'failed';

export function subscribeToExpenses(
  householdId: Uuid,
  onChange: () => void,
  onStatus: (status: LiveStatus, detail: string | null) => void = () => {},
): () => void {
  const client = supabase();

  onStatus('connecting', null);

  let channel: RealtimeChannel | null = null;
  let cancelled = false;

  const join = (): RealtimeChannel =>
    client
      .channel(`expense_txn:${householdId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'expense_txn',
          filter: `household_id=eq.${householdId}`,
        },
        () => {
          if (import.meta.env.DEV) {
            // console.info, not console.debug: Chrome files debug under
            // Verbose, which its default log level hides — a diagnostic
            // nobody can see is not a diagnostic.
            console.info('[realtime] change received on expense_txn');
          }
          onChange();
        },
      )
      // The status callback is not optional in practice. Without it a channel
      // that never joins — the table missing from the publication, a policy
      // refusing the subscriber, a stale token — looks exactly like a channel
      // that joined and has nothing to report, and the screen quietly stops
      // being live with no way to tell.
      .subscribe((status, error) => {
        if (status === 'SUBSCRIBED') {
          onStatus('live', null);
          return;
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          onStatus('failed', error?.message ?? status);
        }
      });

  // The token must be in Realtime's hands BEFORE the channel joins, not merely
  // on its way there. setAuth is asynchronous and subscribe is not, so a
  // channel started straight from an effect can join carrying the publishable
  // key rather than the session — which joins perfectly well and then delivers
  // nothing, because Realtime checks the row policies per change and every one
  // of them fails.
  void (async () => {
    const { data } = await client.auth.getSession();
    if (cancelled) return;

    if (data.session !== null) {
      await client.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
    }

    channel = join();
  })();

  return () => {
    cancelled = true;
    if (channel !== null) void client.removeChannel(channel);
  };
}

/**
 * Correct an entry.
 *
 * "Transactions are freely editable until a figure has been relied upon (a
 * frozen snapshot, a completed tax year, a generated report) — after that,
 * void and re-enter." Nothing in this schema marks a period as relied upon
 * yet, so everything is still editable and the rule is honoured by offering
 * voiding beside editing rather than by refusing.
 *
 * Only the fields given are touched. Attribution is not among them: moving a
 * spend to another member is a different act from correcting its amount, and
 * a form that quietly allowed it would let a contributor's entry be
 * reassigned by somebody who cannot file for others.
 */
export async function updateExpense(input: {
  id: Uuid;
  date?: IsoDate;
  amount?: Money;
  payee?: string | null;
  categoryId?: Uuid | null;
  visibility?: Visibility;
}): Promise<void> {
  const client = supabase();

  if (input.amount !== undefined && input.amount.minor <= 0n) {
    throw new Error('An expense is a positive amount.');
  }

  const patch: Record<string, unknown> = {};
  if (input.date !== undefined) patch['txn_date'] = input.date;
  if (input.amount !== undefined) {
    patch['amount_minor'] = input.amount.minor.toString();
    patch['currency'] = input.amount.currency;
  }
  if (input.payee !== undefined) patch['payee'] = input.payee;
  if (input.categoryId !== undefined) patch['category_id'] = input.categoryId;
  if (input.visibility !== undefined) patch['visibility'] = input.visibility;

  if (Object.keys(patch).length === 0) return;

  const result = await client.from('expense_txn').update(patch).eq('id', input.id).select('id');
  if (result.error !== null) throw asRepositoryError(result.error);

  // An update the policy refuses matches no row and reports no error, which
  // would look exactly like success. Say so instead.
  if ((result.data ?? []).length === 0) {
    throw new Error('That entry is not yours to change.');
  }
}

/**
 * Void an entry rather than delete it.
 *
 * "Deletes are soft everywhere." There is no delete grant on this table and no
 * delete policy, so a hard delete is impossible from a client even by mistake
 * — this is the only way an entry stops counting, and it stays on the ledger
 * afterwards where anybody can see it was voided.
 */
export async function voidExpense(id: Uuid): Promise<void> {
  const client = supabase();

  const { data: user, error: userError } = await client.auth.getUser();
  if (userError !== null) throw asRepositoryError(userError);

  const account = await client
    .from('user_account')
    .select('id')
    .eq('auth_user_id', user.user?.id ?? '')
    .single();
  if (account.error !== null) throw asRepositoryError(account.error);

  // Both columns or neither: the table has a check constraint saying so,
  // because a voided_at with nobody attached is an entry that stopped
  // counting and nobody admits to.
  const result = await client
    .from('expense_txn')
    .update({ voided_at: new Date().toISOString(), voided_by: (account.data as { id: string }).id })
    .eq('id', id)
    .select('id');
  if (result.error !== null) throw asRepositoryError(result.error);
  if ((result.data ?? []).length === 0) {
    throw new Error('That entry is not yours to void.');
  }
}

/**
 * What everyone else in the household spent privately, between two dates.
 *
 * The one read in this file that does not go through a table. It cannot: the
 * rows are hidden from the caller by policy, which is the point, so the sum
 * comes from a security-definer function that reads past that policy and
 * returns only totals. Section 20 requires both halves — "household totals
 * must include private amounts or the numbers disagree between members" and
 * "the line-item detail is returned to nobody else, the owner included."
 *
 * The caller's own private spending is deliberately absent. They can already
 * read those rows and this screen already counts them under their real
 * categories; adding them here would count them twice.
 *
 * Failing is not the same as empty, and this must not be caught and flattened
 * into []. A household with private spending would then quietly show a total
 * that is too low, which is the exact failure the function exists to prevent.
 */
export async function listPersonalSpend(options: {
  householdId: Uuid;
  from: IsoDate;
  to: IsoDate;
}): Promise<readonly PersonalSpend[]> {
  const client = supabase();

  // Named arguments, not positional: PostgREST resolves a function by
  // parameter name, and a positional call would not find it at all.
  const { data, error } = await client.rpc('personal_expense_totals', {
    target_household_id: options.householdId,
    from_date: options.from,
    to_date: options.to,
  });

  if (error !== null) throw asRepositoryError(error);
  if (data === null) return [];
  if (!Array.isArray(data)) {
    throw new MalformedRowError('personal_expense_totals', 'did not return a set of rows');
  }

  return data.map((row: unknown) => {
    const record = requireRecord(row, 'personal_expense_totals');
    return {
      memberId: requireString(record['member_id'], 'personal_expense_totals.member_id'),
      // toBigIntExact refuses a figure too large to have survived JSON rather
      // than rounding it, so a sum that cannot be trusted throws instead of
      // quietly understating a household total by a few paise.
      total: money(
        toBigIntExact(record['total_minor'], 'personal_expense_totals.total_minor'),
        requireString(record['currency'], 'personal_expense_totals.currency'),
      ),
    };
  });
}

/**
 * The caller's own private spending in a period, entry by entry.
 *
 * `personal_expense_totals` is other members' private spending as one sum each, and the household's
 * shared totals leave all private spending out, so the caller's own private rows are the third part of
 * what the household spends. Row-level security returns a personal row to the member it belongs to and
 * to nobody else, so asking for personal rows returns exactly these.
 *
 * Counted, not trusted: if the server returned fewer rows than there are (a row cap), the sum would be
 * short and nothing would say so, so a short page is an error and not a smaller total.
 */
export async function listOwnPrivateSpend(options: {
  householdId: Uuid;
  from: IsoDate;
  to: IsoDate;
}): Promise<readonly { readonly date: IsoDate; readonly amount: Money }[]> {
  const { data, error, count } = await supabase()
    .from('expense_txn')
    .select('txn_date, amount_minor::text, currency', { count: 'exact' })
    .eq('household_id', options.householdId)
    .eq('visibility', 'personal')
    .is('voided_at', null)
    .gte('txn_date', options.from)
    .lte('txn_date', options.to)
    .limit(5000);

  if (error !== null) throw asRepositoryError(error);
  const rows = data ?? [];
  if (count !== null && rows.length < count) {
    throw new MalformedRowError('expense_txn', `returned ${String(rows.length)} of ${String(count)} private entries`);
  }

  return rows.map((row: unknown) => {
    const record = requireRecord(row, 'expense_txn');
    return {
      date: requireString(record['txn_date'], 'expense_txn.txn_date'),
      amount: money(
        toBigIntExact(record['amount_minor'], 'expense_txn.amount_minor'),
        requireString(record['currency'], 'expense_txn.currency'),
      ),
    };
  });
}

/** Today, in Kolkata, as the quick-add form's default. */
export function todayInIst(): string {
  return istCalendarDate(new Date());
}

interface ProviderError {
  readonly message: string;
  readonly code?: string | undefined;
}

/**
 * Provider errors stop here too. A component should never have to know what a
 * PostgREST error code looks like.
 */
function asRepositoryError(error: ProviderError): Error {
  // 42501 is a policy refusal: the row exists or the write was attempted, and
  // the database said no. Worth naming plainly rather than leaking a code.
  if (error.code === '42501') {
    return new Error('You do not have permission to do that in this household.');
  }
  if (error.code === 'PGRST116') {
    return new Error('That record is not available to you.');
  }
  return new Error(error.message);
}
