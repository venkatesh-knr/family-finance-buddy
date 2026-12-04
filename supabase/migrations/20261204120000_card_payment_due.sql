-- Family Finance Buddy — the payment a card statement asks for, and by when (docs/design/calendar.md sections 2 and 9, question 5; docs/build-plan.md step 8).
--
-- FOR REVIEW. Not applied. Shown before any screen is built on it (CLAUDE.md). It does not reach the live project until the maintainer runs `supabase db push` (merging does not).
--
-- A card statement prints a payment due date. The importer reads it (`paymentDueDate`) and has kept none of it: the only thing recorded of a statement is a *balance*, and a month-end
-- card records a balance only for a statement dated on a month end, so a statement of 14 November for a month-end card records nothing at all, and nothing is left to hang a due date on.
-- The owner decided (29 November 2026) that the Calendar shows a card's payment due, from the latest statement, and "the most expensive date to miss". That needs the date kept, for every card,
-- whichever way it closes its month. So it is a small table of its own and not a column on `account_balance`.
--
-- What it adds: public.card_payment_due, one row per card statement that states a due date and a sum owed: the statement's date, the day the payment is due, what is due, and the batch that
-- stated it. The Calendar reads the latest row of each card (a later statement supersedes an earlier, as a later stated balance does) and nothing else reads it: no figure is worked out from it
-- and the month close does not see it. It is a stated fact about a bill, and the bill's payment is the person's own business with their bank.
--
-- Who may read and write it is the account's: read by whoever can read the account the row names (the subquery runs as the caller, so an account that is not theirs hides its due as it hides its
-- balance); written by an owner, a partner and a contributor, as a statement import is. No client has a delete: a statement read again replaces its own row (one per card and statement date), and
-- a batch that is reversed leaves the date it stated, which a later statement replaces.
--
-- The audit trigger is in this migration (CLAUDE.md). Shape: the sum is above nothing (a card in credit has no payment to make, and none is recorded), the due date is no earlier than the
-- statement and no more than 60 days after it (a misread year is not a due date), and the currency is the account's own, as the composite key makes the database enforce.

create table public.card_payment_due (
  id               uuid        primary key default gen_random_uuid(),
  household_id     uuid        not null references public.household (id) on delete restrict,
  account_id       uuid        not null,

  -- The statement's date, and the day the payment is due. Dates in IST, as the statement prints them.
  statement_on     date        not null,
  due_on           date        not null,

  -- What the statement says is due, in the account's own currency, above nothing.
  amount_minor     bigint      not null check (amount_minor > 0),
  currency         text        not null check (currency ~ '^[A-Z]{3}$'),

  source_batch_id  uuid,

  created_by       uuid        not null default app.current_account_id()
                               references public.user_account (id) on delete restrict,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint card_payment_due_not_before_the_statement check (due_on >= statement_on),
  constraint card_payment_due_within_sixty_days        check (due_on <= statement_on + 60),

  constraint card_payment_due_account_in_household_fkey
    foreign key (household_id, account_id, currency)
    references public.account (household_id, id, currency) on delete restrict,

  constraint card_payment_due_batch_in_household_fkey
    foreign key (household_id, source_batch_id)
    references public.import_batch (household_id, id) on delete restrict
);

comment on table public.card_payment_due is
  'The payment a card statement asks for: its date, the day it is due and the sum. Read as the account it names is. A stated fact for the Calendar; no figure is worked out from it.';

-- One row per card and statement date: a statement read again replaces its own.
create unique index card_payment_due_one_per_statement on public.card_payment_due (account_id, statement_on);
create index card_payment_due_household_idx on public.card_payment_due (household_id, due_on desc);

create trigger card_payment_due_touch_updated_at
  before update on public.card_payment_due
  for each row execute function app.touch_updated_at();

create trigger card_payment_due_audit
  after insert or update or delete on public.card_payment_due
  for each row execute function app.write_audit();

alter table public.card_payment_due enable row level security;
alter table public.card_payment_due force row level security;

revoke all on public.card_payment_due from public, anon, authenticated;
grant select, insert, update on public.card_payment_due to authenticated;

-- A due follows its account, as a balance does: it is read by whoever can read the account, because the subquery runs as the caller.
create policy card_payment_due_select_follows_account
  on public.card_payment_due
  for select
  to authenticated
  using (
    household_id in (select app.household_ids())
    and exists (select 1 from public.account a where a.id = card_payment_due.account_id)
  );

create policy card_payment_due_insert
  on public.card_payment_due
  for insert
  to authenticated
  with check (
    app.household_role(household_id) in ('owner', 'partner', 'contributor')
    and created_by = (select app.current_account_id())
    and exists (select 1 from public.account a where a.id = card_payment_due.account_id)
  );

create policy card_payment_due_update
  on public.card_payment_due
  for update
  to authenticated
  using (
    app.household_role(household_id) in ('owner', 'partner', 'contributor')
    and exists (select 1 from public.account a where a.id = card_payment_due.account_id)
  )
  with check (
    app.household_role(household_id) in ('owner', 'partner', 'contributor')
    and exists (select 1 from public.account a where a.id = card_payment_due.account_id)
  );

create policy require_second_factor
  on public.card_payment_due
  as restrictive
  for all
  to authenticated
  using (app.has_second_factor())
  with check (app.has_second_factor());


-- ═══════════════════════════════════════════════ the demo reset
--
-- Re-created from 20261120120000 with the new table cleared before the accounts it cites. Without it the reset's own guard (below) refuses the whole reset the first time a demo
-- household has a due, and names this table.

create or replace function public.reset_demo_household(target_household_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_kind    text;
  v_account uuid;
  v_table   text;
  v_left    boolean;
begin
  if not app.has_second_factor() then
    raise exception 'Resetting needs an authenticator code in this session, not only a password.'
      using errcode = '42501';
  end if;

  -- One message whether the household is somebody else's or does not exist,
  -- so a probe learns nothing about ids that are not the caller's.
  if app.household_role(target_household_id) is distinct from 'owner' then
    raise exception 'Only an owner can reset a demo household.' using errcode = '42501';
  end if;

  -- Locked, so two resets at once run one after the other rather than
  -- interleaving deletes and inserts into a state neither of them meant.
  select h.kind into v_kind
    from public.household h
   where h.id = target_household_id
     for update;

  if v_kind is distinct from 'demo' then
    raise exception 'This household is not marked demo, and only a demo household can be reset. Nothing was changed.'
      using errcode = '22023';
  end if;

  v_account := app.current_account_id();

  -- ── the wipe, children before parents ─────────────────────────────────
  --
  -- Every foreign key here is `on delete restrict`, deliberately, so the order
  -- is forced and a mistake in it fails loudly rather than cascading.

    -- Deposits and bonds hang off a holding by a restricting foreign key, so they go first. The earlier
  -- definition of this function predates them, which left a demo household that held a deposit or a
  -- bond unable to be reset at all: the delete of its holdings was refused and the whole reset rolled
  -- back. The rating log is append-only for everybody who can sign in; a reset is not one of them, and
  -- the audit trail of those rows stays where it is.
  -- A PPF's account and entries hang off its holding by a restricting foreign key, so they go with the deposits and
  -- bonds, before the holdings. The rate table has no household and is not touched.
  delete from public.ppf_entry           where household_id = target_household_id;
  delete from public.ppf_account         where household_id = target_household_id;
  delete from public.bond_rating_change  where household_id = target_household_id;
  delete from public.deposit_renewal     where household_id = target_household_id;
  delete from public.fixed_income_terms  where household_id = target_household_id;

  -- A property's valuations and improvements hang off it, and it can cite a loan, so all three go before
  -- the liabilities they point at. Nothing cites a property.
  delete from public.property_valuation   where household_id = target_household_id;
  delete from public.property_improvement where household_id = target_household_id;
  delete from public.property             where household_id = target_household_id;

  -- A policy can cite a holding (a ULIP's surrender value) by a restricting foreign key, so the policies
  -- go before the holdings they point at.
  delete from public.insurance_policy   where household_id = target_household_id;

  delete from public.valuation_snapshot where household_id = target_household_id;
  delete from public.lot                where household_id = target_household_id;
  delete from public.disposal           where household_id = target_household_id;
  delete from public.holding            where household_id = target_household_id;
  delete from public.instrument         where household_id = target_household_id;

  -- A witness cites the entry it saw by a restricting foreign key, so the witnesses go before the entries.
  delete from public.expense_witness    where household_id = target_household_id;
  delete from public.expense_txn        where household_id = target_household_id;
  delete from public.credit_entry       where household_id = target_household_id;
  -- A loan payment cites a loan and, when it names one, an account by restricting foreign keys, so it goes before both.
  delete from public.loan_payment       where household_id = target_household_id;
  delete from public.spend_statement    where household_id = target_household_id;
  delete from public.account_transfer   where household_id = target_household_id;
  delete from public.account_balance    where household_id = target_household_id;
  -- A month closed without a card cites the card, and a card's EMI debt cites it too, so both go before the accounts.
  delete from public.close_without_card where household_id = target_household_id;
  -- A statement's payment due cites the card by a restricting foreign key too.
  delete from public.card_payment_due   where household_id = target_household_id;
  delete from public.liability          where household_id = target_household_id;
  -- A rule's entries cite it by a restricting foreign key, so the rules go once the entries have.
  delete from public.recurring_rule     where household_id = target_household_id;
  -- A batch of statements cites the account it was of by a restricting foreign key, and the batches go last, so the reference is cleared before the accounts go.
  update public.import_batch            set account_id = null where household_id = target_household_id and account_id is not null;
  delete from public.account            where household_id = target_household_id;
  delete from public.income_entry       where household_id = target_household_id;
  delete from public.budget             where household_id = target_household_id;
  delete from public.expense_category   where household_id = target_household_id;

  delete from public.fx_rate            where household_id = target_household_id;
  delete from public.gold_rate          where household_id = target_household_id;

  -- After the rows that cite it. An import is the record of a file somebody
  -- imported into this household, and a sandbox emptied of everything that
  -- file wrote has no use for the record of having written it.
  -- An upload's ledger and its references point at the batch by a restricting foreign key, so they go before it. The ledger holds
  -- the images of rows this wipe has just removed, and has no use after it.
  delete from public.import_batch_row   where household_id = target_household_id;
  delete from public.import_ref         where household_id = target_household_id;
  delete from public.import_batch       where household_id = target_household_id;

  -- Members nobody signs in as — the seed's Meera and Priya, and anyone added
  -- by hand. A member with a membership, live or revoked, is a person with a
  -- login and stays: the membership's own foreign key would refuse otherwise.
  delete from public.member m
   where m.household_id = target_household_id
     and not exists (select 1 from public.membership ms where ms.member_id = m.id);

  update public.household
     set fire_multiplier                = default,
         fire_inflation_pct             = default,
         fire_years_ahead               = default,
         fire_return_pct                = default,
         fire_step_up_pct               = default,
         fire_monthly_contribution_minor = default,
         cover_dependency_years         = default,
         property_valuation_stale_months = default
   where id = target_household_id;

  -- ── the guard against the next table ──────────────────────────────────
  --
  -- The list above is complete today. The day somebody adds a household table
  -- and forgets this function, a reset would quietly leave that table's rows
  -- behind, and "a known state" would stop being true without anything saying
  -- so. So: every table in public carrying a household_id, other than the ones
  -- kept on purpose, must now be empty for this household — or the whole
  -- reset is rolled back and names the table it does not know about.
  --
  -- It has now done that for `import_batch`, `close_without_card` and `card_payment_due`.
  for v_table in
    select c.relname
      from pg_catalog.pg_attribute a
      join pg_catalog.pg_class c     on c.oid = a.attrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and a.attname = 'household_id'
       and not a.attisdropped
       and c.relname not in ('member', 'membership', 'invite', 'audit_log')
  loop
    execute format('select exists (select 1 from public.%I where household_id = $1)', v_table)
       into v_left
      using target_household_id;

    if v_left then
      raise exception 'Reset does not know how to clear %. Add it to public.reset_demo_household. Nothing was changed.', v_table;
    end if;
  end loop;

  -- ── and the seed again ────────────────────────────────────────────────
  perform app.seed_demo_household(target_household_id, v_account);
end;
$fn$;

comment on function public.reset_demo_household(uuid) is
  'Owner only, second factor required, demo households only. Hard-deletes the household''s data — imports included, never its members with logins, memberships, invites or audit history — and reseeds it.';

revoke all on function public.reset_demo_household(uuid) from public;
grant execute on function public.reset_demo_household(uuid) to authenticated;
