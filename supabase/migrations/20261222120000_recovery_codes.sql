-- Family Finance Buddy — recovery codes (docs/design/recovery.md, roadmap slice 4.6, slice A: the database).
--
-- FOR REVIEW. Not applied to the live database. CI's policy suite applies it to a fresh database and runs supabase/tests/recovery_code.test.sql
-- against it; Docker is blocked on the maintainer's machine, so CI is the only place it runs. This file is the schema, its access rules and the
-- functions that make, spend and retire a code, and nothing else: no screen, no repository code, and no edge function. `recover-sign-in` (the next
-- part of slice A) is what removes the authenticator after `spend_recovery_code` says yes, and it is the only caller of that function.
--
--   recovery_code      one row per code: a person's ten, until they make ten more. The code itself is never stored, only a hash.
--   recovery_throttle  how many wrong codes an account has tried, and until when it is refused. No client reads or writes it.
--
-- ── how it differs from the design text, and why ─────────────────────────────────────────────
--
-- 1. The hash is bcrypt (pgcrypto `crypt`, cost 10), not sha256 as `invite.code_hash` is. A code is about fifty bits: against an unsalted fast hash
--    that is a few GPU-days for anybody holding a copy of the table (a backup dump, which this project now makes nightly), and against bcrypt at this
--    cost it is not. The price is about a tenth of a second per code checked, at most ten checks per attempt, behind a limit of five attempts.
-- 2. `reset_demo_household` is NOT changed. It deletes household rows and keeps the account, and these codes belong to the account, so a reset does
--    not touch them. Re-creating that function for a table it has no reason to clear would put a hundred lines at risk for nothing.
-- 3. The export list names neither table, in `NOT_EXPORTED`, with this reason: they hold an account's credentials and not the household's records,
--    and nothing about them belongs in a spreadsheet, not even a count.
-- 4. A wrong code is counted, and refused, and returned as an answer (`invalid` with the tries left, `locked` with the time), never raised. A raise rolls the transaction back and the
--    count with it, which would make the limit decorative.
-- 5. A wrong code during a lock is refused and is NOT written to the audit log. The lock is, and so is every wrong code before it (at most five an
--    interval). Writing one row per attempt during the lock would let anyone holding a first-level token fill the log.
--
-- ── access ───────────────────────────────────────────────────
--
-- A person reads their own rows, and of those only the columns that are not the hash. Nobody inserts, updates or deletes through a client: making,
-- spending and retiring are definer functions with `search_path` set. Making and retiring are for the caller's own account and need the second factor
-- in the session; spending takes an account on trust and is therefore for `service_role` and nobody else, like `redeem_invite`.
--
-- ── who is told ──────────────────────────────────────────────
--
-- Every making, retiring, spend, wrong code and lock writes `audit_log` rows named `recovery_event`, one for each household the account belongs to,
-- carrying a stable event name and no figure and never a code. Who reads one: the person it is about, and every owner of that household. Not a
-- partner, a contributor or a viewer, who read the household's other audit rows: that is the one new policy below. The in-app notice (a later part of
-- slice A) is made from these rows, and so is an email if one is ever added (RC-I12).
--
-- ── the audit trigger ────────────────────────────────────────
--
-- `recovery_code` has its own audit trigger in this migration, as every table holding personal data does, but not the generic one: that records the
-- whole row, and this row holds a hash. `app.write_recovery_code_audit()` records the row without `code_hash`. Its rows carry no household and so are
-- readable by no client; they are the log's own account of the table, and the `recovery_event` rows are what a person is shown.

-- ═══════════════════════════════════════════════ 1. the tables

create table public.recovery_code (
  id               uuid        primary key default gen_random_uuid(),
  user_account_id  uuid        not null references public.user_account (id) on delete restrict,

  -- bcrypt of the ten characters, salt included. The code is never stored, and the hash is readable by no client.
  code_hash        text        not null,

  created_at       timestamptz not null default now(),
  used_at          timestamptz,
  retired_at       timestamptz,

  -- A code is spent or retired, not both: retiring a set retires what is left of it, and a spent code stays spent.
  constraint recovery_code_spent_or_retired check (used_at is null or retired_at is null)
);

comment on table public.recovery_code is
  'One of a person''s recovery codes (recovery.md). Belongs to an account, not a household. Only a bcrypt hash is kept. No client inserts, updates or deletes; the hash is readable by no client.';
comment on column public.recovery_code.code_hash is
  'bcrypt (pgcrypto crypt, cost 10) of the ten-character code. Not selectable by any client role (RC-I4).';

create index recovery_code_account_idx on public.recovery_code (user_account_id);

create table public.recovery_throttle (
  user_account_id    uuid        primary key references public.user_account (id) on delete restrict,
  -- Wrong codes since `window_started_at`; five inside fifteen minutes lock the account for an hour.
  failures           integer     not null default 0 check (failures >= 0),
  window_started_at  timestamptz,
  locked_until       timestamptz
);

comment on table public.recovery_throttle is
  'How many wrong recovery codes an account has tried, and until when it is refused (RC-I6). Written only by spend_recovery_code; no client role has any grant on it.';

-- ═══════════════════════════════════════════════ 2. what the tables refuse

-- A code is made once and then only spent or retired, once. This does not stand in for the grants (no client can update at all); it makes the table
-- itself say it, so a later function that forgets cannot rewrite a hash or un-spend a code.
create function app.recovery_code_guard()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.id is distinct from old.id
     or new.user_account_id is distinct from old.user_account_id
     or new.code_hash is distinct from old.code_hash
     or new.created_at is distinct from old.created_at then
    raise exception 'A recovery code is only ever spent or retired.' using errcode = '22023';
  end if;
  if old.used_at is not null and new.used_at is distinct from old.used_at then
    raise exception 'A spent recovery code stays spent.' using errcode = '22023';
  end if;
  if old.retired_at is not null and new.retired_at is distinct from old.retired_at then
    raise exception 'A retired recovery code stays retired.' using errcode = '22023';
  end if;
  return new;
end;
$fn$;

revoke all on function app.recovery_code_guard() from public;

create trigger recovery_code_guard
  before update on public.recovery_code
  for each row execute function app.recovery_code_guard();

-- The audit trigger: the row, without its hash.
create function app.write_recovery_code_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_before jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) - 'code_hash' end;
  v_after  jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) - 'code_hash' end;
begin
  insert into public.audit_log (household_id, actor, entity, entity_id, action, before, after, member_id, visibility)
  values (null, auth.uid(), tg_table_name, coalesce(new.id, old.id), lower(tg_op), v_before, v_after, null, 'personal');
  return coalesce(new, old);
end;
$fn$;

comment on function app.write_recovery_code_audit() is
  'The audit trigger of recovery_code: the row as it was and became, without the hash. Its rows name no household and so are read by no client.';

revoke all on function app.write_recovery_code_audit() from public, anon, authenticated;

create trigger recovery_code_audit
  after insert or update or delete on public.recovery_code
  for each row execute function app.write_recovery_code_audit();

-- ═══════════════════════════════════════════════ 3. access

alter table public.recovery_code enable row level security;
alter table public.recovery_code force row level security;
alter table public.recovery_throttle enable row level security;
alter table public.recovery_throttle force row level security;

revoke all on table public.recovery_code from public, anon, authenticated;
revoke all on table public.recovery_throttle from public, anon, authenticated;

-- Column by column, so `select *` is refused and the hash cannot be read by accident or on purpose.
grant select (id, user_account_id, created_at, used_at, retired_at) on table public.recovery_code to authenticated;

create policy recovery_code_select_own
  on public.recovery_code
  for select
  to authenticated
  using (user_account_id = (select app.current_account_id()));

create policy require_second_factor
  on public.recovery_code
  as restrictive
  for all
  to authenticated
  using (app.has_second_factor())
  with check (app.has_second_factor());

-- A policy that says no, so that the table has one and the schema-wide assertion ("every table has a policy") is held honestly. The grants already
-- give a client nothing on this table; this is the same answer said where the policies are read.
create policy recovery_throttle_no_client
  on public.recovery_throttle
  for all
  to authenticated
  using (false)
  with check (false);

comment on policy recovery_code_select_own on public.recovery_code is
  'A person reads their own recovery codes, and of those only the columns that are not the hash (the column grant). Nobody else reads them, an owner included.';
comment on policy recovery_throttle_no_client on public.recovery_throttle is
  'No client reads or writes the attempt counter. It is written by spend_recovery_code and read by nobody.';

-- ═══════════════════════════════════════════════ 4. what is written down, and who may read it

-- One audit row for each household the account belongs to, so that every owner of each is told. `personal` and carrying the person's own member, so the
-- ordinary audit policies show it to that person only; the policy below adds the household's owners. An account with no live membership (not yet
-- accepted, or removed) gets one row with no household, which no client reads and the log keeps.
create function app.record_recovery_event(p_account uuid, p_event text, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth  uuid;
  v_row   record;
  v_count integer := 0;
begin
  select ua.auth_user_id into v_auth from public.user_account ua where ua.id = p_account;

  for v_row in
    select m.household_id, m.member_id
      from public.membership m
     where m.user_account_id = p_account and m.revoked_at is null
  loop
    insert into public.audit_log (household_id, actor, entity, entity_id, action, after, member_id, visibility)
    values (v_row.household_id, v_auth, 'recovery_event', p_account, 'insert',
            jsonb_build_object('event', p_event) || coalesce(p_detail, '{}'::jsonb), v_row.member_id, 'personal');
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    insert into public.audit_log (household_id, actor, entity, entity_id, action, after, member_id, visibility)
    values (null, v_auth, 'recovery_event', p_account, 'insert',
            jsonb_build_object('event', p_event) || coalesce(p_detail, '{}'::jsonb), null, 'personal');
  end if;
end;
$fn$;

comment on function app.record_recovery_event(uuid, text, jsonb) is
  'Writes one recovery_event audit row per household of the account, with a stable event name and no figure and never a code (RC-I5, RC-I12). Called only by the recovery functions.';

revoke all on function app.record_recovery_event(uuid, text, jsonb) from public, anon, authenticated;

create policy audit_log_select_recovery_event
  on public.audit_log
  for select
  to authenticated
  using (
    entity = 'recovery_event'
    and household_id in (select app.household_ids())
    and (
      app.household_role(household_id) = 'owner'
      or member_id = app.current_member_id(household_id)
    )
  );

comment on policy audit_log_select_recovery_event on public.audit_log is
  'A recovery event is read by the person it is about and by every owner of that household, and by nobody else: not a partner, not a viewer, who read the household''s other audit rows (RC-I5).';

-- ═══════════════════════════════════════════════ 5. making a set

-- Ten codes, once. Returned to the caller and never again; only their hashes are kept. Whatever was left of an earlier set is retired in the same
-- transaction, so there is never a moment with two sets (RC-I3). The second factor is required in the session: a password alone cannot make codes, and
-- nobody can make them for anybody else, since the only account here is the caller's own.
create function public.generate_recovery_codes()
returns text[]
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  c_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_auth     uuid := auth.uid();
  v_account  uuid;
  v_codes    text[] := '{}';
  v_code     text;
  v_bytes    bytea;
  i          integer;
  j          integer;
begin
  if v_auth is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not app.has_second_factor() then
    raise exception 'Making recovery codes needs an authenticator code in this session, not only a password.' using errcode = '42501';
  end if;

  select ua.id into v_account from public.user_account ua where ua.auth_user_id = v_auth;
  if v_account is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  -- One at a time per account, so two devices making codes at once leave one set and not two.
  insert into public.recovery_throttle (user_account_id) values (v_account) on conflict (user_account_id) do nothing;
  perform 1 from public.recovery_throttle t where t.user_account_id = v_account for update;

  update public.recovery_code
     set retired_at = now()
   where user_account_id = v_account and used_at is null and retired_at is null;

  for i in 1..10 loop
    -- Thirty-two characters and 256 values of a byte: masking with 31 is exactly uniform, with none of the bias `random()` would have.
    v_bytes := extensions.gen_random_bytes(10);
    v_code := '';
    for j in 0..9 loop
      v_code := v_code || substr(c_alphabet, 1 + (get_byte(v_bytes, j) & 31), 1);
    end loop;
    insert into public.recovery_code (user_account_id, code_hash)
    values (v_account, extensions.crypt(v_code, extensions.gen_salt('bf', 10)));
    v_codes := v_codes || v_code;
  end loop;

  perform app.record_recovery_event(v_account, 'recovery_codes_generated', jsonb_build_object('count', 10));
  return v_codes;
end;
$fn$;

comment on function public.generate_recovery_codes() is
  'The caller''s own ten recovery codes, returned once. Retires whatever was left of the last set in the same transaction. Needs the second factor in the session.';

revoke all on function public.generate_recovery_codes() from public, anon, authenticated;
grant execute on function public.generate_recovery_codes() to authenticated;

-- Retire what is left of the caller's set, making none. For leaving the codes screen without ticking "I have kept these": those ten are then no use to
-- anyone, and a person with none is offered a new set at the next sign-in (recovery.md, "Added by the boards", 1).
create function public.retire_recovery_codes()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_auth    uuid := auth.uid();
  v_account uuid;
  v_count   integer;
begin
  if v_auth is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not app.has_second_factor() then
    raise exception 'Retiring recovery codes needs an authenticator code in this session, not only a password.' using errcode = '42501';
  end if;

  select ua.id into v_account from public.user_account ua where ua.auth_user_id = v_auth;
  if v_account is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  update public.recovery_code
     set retired_at = now()
   where user_account_id = v_account and used_at is null and retired_at is null;
  get diagnostics v_count = row_count;

  if v_count > 0 then
    perform app.record_recovery_event(v_account, 'recovery_codes_retired', jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$fn$;

comment on function public.retire_recovery_codes() is
  'Retires every code of the caller''s that is neither spent nor retired, and returns how many. Needs the second factor in the session.';

revoke all on function public.retire_recovery_codes() from public, anon, authenticated;
grant execute on function public.retire_recovery_codes() to authenticated;

-- ═══════════════════════════════════════════════ 6. spending one

-- Checks a code for an account and spends it. The ONLY caller is the edge function `recover-sign-in`, which holds the secret key and reads the account
-- from the caller's token, never from the request (RC-I2). This function takes the account on trust, so it is for service_role and nobody else, as
-- redeem_invite is.
--
-- It returns an answer and does not raise for a wrong code, so that the count it writes is committed with it. The answer is a small JSON object, so
-- that the screen can say what the boards draw: {"result":"ok","left":n} (codes still unspent), {"result":"invalid","remaining":n} (tries before the
-- lock) or {"result":"locked","until":t}. It carries no code and no hash. Five wrong codes inside fifteen minutes lock the account for an hour (RC-I6), and while it is locked even a right code is refused. The limit is
-- here and not in the function in front of it, so calling the admin API directly cannot go round it.
create function public.spend_recovery_code(for_auth_user uuid, code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  c_window  constant interval := interval '15 minutes';
  c_lock    constant interval := interval '1 hour';
  c_allowed constant integer  := 5;
  v_account  uuid;
  v_typed    text;
  v_throttle public.recovery_throttle;
  v_match    uuid;
begin
  if for_auth_user is null then
    return jsonb_build_object('result', 'invalid', 'remaining', 0);
  end if;

  select ua.id into v_account from public.user_account ua where ua.auth_user_id = for_auth_user;
  if v_account is null then
    return jsonb_build_object('result', 'invalid', 'remaining', 0);
  end if;

  insert into public.recovery_throttle (user_account_id) values (v_account) on conflict (user_account_id) do nothing;
  -- Locked, so two attempts racing cannot both be counted as the first.
  select * into v_throttle from public.recovery_throttle t where t.user_account_id = v_account for update;

  if v_throttle.locked_until is not null and v_throttle.locked_until > now() then
    return jsonb_build_object('result', 'locked', 'until', v_throttle.locked_until);
  end if;

  v_typed := regexp_replace(upper(coalesce(code, '')), '[^0-9A-Z]', '', 'g');

  if v_typed ~ '^[0-9A-HJKMNP-TV-Z]{10}$' then
    select rc.id into v_match
      from public.recovery_code rc
     where rc.user_account_id = v_account
       and rc.used_at is null and rc.retired_at is null
       and extensions.crypt(v_typed, rc.code_hash) = rc.code_hash
     limit 1
       for update;
  end if;

  if v_match is not null then
    update public.recovery_code set used_at = now() where id = v_match;
    update public.recovery_throttle
       set failures = 0, window_started_at = null, locked_until = null
     where user_account_id = v_account;
    perform app.record_recovery_event(v_account, 'recovery_code_used');
    return jsonb_build_object(
      'result', 'ok',
      'left', (select count(*) from public.recovery_code rc
                where rc.user_account_id = v_account and rc.used_at is null and rc.retired_at is null)
    );
  end if;

  -- A wrong code: counted, in a window that starts at the first of them and is forgotten after fifteen minutes.
  if v_throttle.window_started_at is null or v_throttle.window_started_at <= now() - c_window then
    v_throttle.failures := 1;
    v_throttle.window_started_at := now();
  else
    v_throttle.failures := v_throttle.failures + 1;
  end if;

  perform app.record_recovery_event(v_account, 'recovery_code_refused');

  if v_throttle.failures >= c_allowed then
    update public.recovery_throttle
       set failures = 0, window_started_at = null, locked_until = now() + c_lock
     where user_account_id = v_account;
    perform app.record_recovery_event(v_account, 'recovery_locked');
    return jsonb_build_object('result', 'locked', 'until', now() + c_lock);
  end if;

  update public.recovery_throttle
     set failures = v_throttle.failures, window_started_at = v_throttle.window_started_at, locked_until = null
   where user_account_id = v_account;
  return jsonb_build_object('result', 'invalid', 'remaining', c_allowed - v_throttle.failures);
end;
$fn$;

comment on function public.spend_recovery_code(uuid, text) is
  'Checks a recovery code for an account and spends it. Returns {result: ok, left} or {result: invalid, remaining} or {result: locked, until}. service_role only, since it takes the account on trust; the edge function reads that account from the caller''s token. Five wrong codes in fifteen minutes lock the account for an hour.';

revoke all on function public.spend_recovery_code(uuid, text) from public, anon, authenticated;
grant execute on function public.spend_recovery_code(uuid, text) to service_role;
