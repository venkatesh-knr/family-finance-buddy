-- Family Finance Buddy — recovery codes (docs/design/recovery.md, roadmap slice 4.6, slice A: the database).
--
-- FOR REVIEW with the migration beside it (20261222120000_recovery_codes.sql). Not run locally: Docker is blocked on the maintainer's machine; CI runs it.
--
-- What it proves:
--   - a set is ten different codes of the right shape, returned once, and only a bcrypt hash of each is kept (RC-I4);
--   - no client reads the hash, another person's rows, or the attempt counter, and none writes anything (RC-I4);
--   - a password alone makes nothing and reads nothing (the second factor is in the session);
--   - a code spends once, a retired one never, and making a new set retires the last one's remainder in the same transaction (RC-I3);
--   - a code is no use to another account (RC-I2, as far as the database can say it: the account is a parameter the edge function fills from the token);
--   - five wrong codes inside fifteen minutes lock the account for an hour, a right code is refused during the lock, the lock and the window end,
--     and a right code clears the count (RC-I6);
--   - every making, retiring, spend, wrong code and lock is an audit row naming the event and holding no code, read by the person and by the
--     household's owners and by nobody else, a partner included (RC-I5, RC-I12);
--   - the table's own audit rows hold no hash, and a code cannot be rewritten, un-spent or both spent and retired.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(57);

-- ============================================================== the fixture
--
--   holder H    partner in household R   (the person with the codes)
--   owner O     owner of household R
--   partner P   partner in household R
--   stranger S  owner of household T

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'ce200000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'holder@recovery.test',   '', now(), now(), now(), '{}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'ce200000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'owner@recovery.test',    '', now(), now(), now(), '{}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'ce200000-0000-4000-8000-0000000000a3', 'authenticated', 'authenticated', 'partner@recovery.test',  '', now(), now(), now(), '{}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'ce200000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'stranger@recovery.test', '', now(), now(), now(), '{}', '{}');

update public.user_account set id = 'de200000-0000-4000-8000-0000000000a1' where auth_user_id = 'ce200000-0000-4000-8000-0000000000a1';
update public.user_account set id = 'de200000-0000-4000-8000-0000000000a2' where auth_user_id = 'ce200000-0000-4000-8000-0000000000a2';
update public.user_account set id = 'de200000-0000-4000-8000-0000000000a3' where auth_user_id = 'ce200000-0000-4000-8000-0000000000a3';
update public.user_account set id = 'de200000-0000-4000-8000-0000000000b1' where auth_user_id = 'ce200000-0000-4000-8000-0000000000b1';

insert into public.household (id, name, kind) values
  ('ee200000-0000-4000-8000-0000000000f1', 'Household R', 'demo'),
  ('ee200000-0000-4000-8000-0000000000f2', 'Household T', 'demo');

insert into public.member (id, household_id, display_name, colour) values
  ('fe200000-0000-4000-8000-0000000000a1', 'ee200000-0000-4000-8000-0000000000f1', 'Holder',   'c1'),
  ('fe200000-0000-4000-8000-0000000000a2', 'ee200000-0000-4000-8000-0000000000f1', 'Owner',    'c2'),
  ('fe200000-0000-4000-8000-0000000000a3', 'ee200000-0000-4000-8000-0000000000f1', 'Partner',  'c3'),
  ('fe200000-0000-4000-8000-0000000000b1', 'ee200000-0000-4000-8000-0000000000f2', 'Stranger', 'c5');

insert into public.membership (user_account_id, household_id, member_id, role) values
  ('de200000-0000-4000-8000-0000000000a1', 'ee200000-0000-4000-8000-0000000000f1', 'fe200000-0000-4000-8000-0000000000a1', 'partner'),
  ('de200000-0000-4000-8000-0000000000a2', 'ee200000-0000-4000-8000-0000000000f1', 'fe200000-0000-4000-8000-0000000000a2', 'owner'),
  ('de200000-0000-4000-8000-0000000000a3', 'ee200000-0000-4000-8000-0000000000f1', 'fe200000-0000-4000-8000-0000000000a3', 'partner'),
  ('de200000-0000-4000-8000-0000000000b1', 'ee200000-0000-4000-8000-0000000000f2', 'fe200000-0000-4000-8000-0000000000b1', 'owner');

-- The codes each set returned, kept where the test can read them and a client role may write them.
create temporary table _codes (gen integer, n integer, code text);
grant all on _codes to authenticated;

-- The word of an answer, so most assertions read as they did when it was a word.
create function pg_temp.spend(a uuid, c text) returns text language sql as $$ select public.spend_recovery_code(a, c) ->> 'result' $$;

-- ============================================== making a set, as the holder, with the second factor (12)

set local role authenticated;
set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ insert into _codes select 1, ord, c from unnest(public.generate_recovery_codes()) with ordinality as t(c, ord) $q$,
  'a person with the second factor in the session makes a set'
);

select is((select count(*)::int from _codes where gen = 1), 10, 'RC-I3 — a set is ten codes');

select is(
  (select count(distinct code)::int from _codes where gen = 1), 10,
  'and ten different ones'
);

select is_empty(
  $q$ select code from _codes where code !~ '^[0-9A-HJKMNP-TV-Z]{10}$' $q$,
  'and each is ten characters of the alphabet, with no I, L, O or U'
);

select is(
  (select count(*)::int from public.recovery_code), 10,
  'the holder reads their own ten rows'
);

select throws_ok(
  $q$ select code_hash from public.recovery_code $q$,
  '42501'::char(5), null::text,
  'RC-I4 — the hash cannot be selected by the person it belongs to'
);

select throws_ok(
  $q$ select * from public.recovery_code $q$,
  '42501'::char(5), null::text,
  'RC-I4 — nor by select *, which would carry it'
);

select throws_ok(
  $q$ insert into public.recovery_code (user_account_id, code_hash) values ('de200000-0000-4000-8000-0000000000a1', 'x') $q$,
  '42501'::char(5), null::text,
  'RC-I4 — a client cannot make a code of its own'
);

select throws_ok(
  $q$ update public.recovery_code set used_at = now() $q$,
  '42501'::char(5), null::text,
  'RC-I3 — a client cannot spend a code, or un-spend one, by writing the row'
);

select throws_ok(
  $q$ delete from public.recovery_code $q$,
  '42501'::char(5), null::text,
  'and cannot delete one'
);

select throws_ok(
  $q$ select * from public.recovery_throttle $q$,
  '42501'::char(5), null::text,
  'RC-I6 — nobody reads the attempt counter through a client'
);

reset role;

select is_empty(
  $q$ select 1 from public.recovery_code rc join _codes c on c.code = rc.code_hash $q$,
  'RC-I4 — what is stored is not the code'
);

-- ============================================== the shape of what is stored (1)

select is(
  (select count(*)::int from public.recovery_code where code_hash like '$2_$10$%'), 10,
  'RC-I4 — each is a bcrypt hash, cost 10, salt included'
);

-- ============================================== a password alone (2)

set local role authenticated;
set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal1"}';

select is(
  (select count(*)::int from public.recovery_code), 0,
  'a password alone reads none of its own codes'
);

select throws_ok(
  $q$ select public.generate_recovery_codes() $q$,
  '42501'::char(5), null::text,
  'and cannot make a set'
);

-- ============================================== nobody else reads them (3)

set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a2';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}';

select is((select count(*)::int from public.recovery_code), 0, 'RC-I4 — an owner of the household reads none of a member''s codes');

set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a3';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a3","role":"authenticated","aal":"aal2"}';

select is((select count(*)::int from public.recovery_code), 0, 'and neither does a partner');

set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000b1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}';

select is((select count(*)::int from public.recovery_code), 0, 'nor does a stranger');

reset role;

-- ============================================== who may call what (3)

select is(
  has_function_privilege('authenticated', 'public.spend_recovery_code(uuid, text)', 'execute'), false,
  'a client cannot spend a code (the secret key and the token are the edge function''s, tested with it): the function takes an account on trust and is for service_role'
);

select is(
  has_function_privilege('anon', 'public.generate_recovery_codes()', 'execute'), false,
  'and anon cannot make a set'
);

select is(
  has_function_privilege('service_role', 'public.spend_recovery_code(uuid, text)', 'execute'), true,
  'service_role can spend one'
);

-- ============================================== spending (6)

select is(
  public.spend_recovery_code('ce200000-0000-4000-8000-0000000000a1', 'ZZZZZZZZZZ'), '{"result":"invalid","remaining":4}'::jsonb,
  'a code nobody was given is refused, and the screen is told four tries are left'
);

select is(
  public.spend_recovery_code('ce200000-0000-4000-8000-0000000000a1',
    (select lower(substr(code, 1, 5) || '-' || substr(code, 6)) from _codes where gen = 1 and n = 1)),
  '{"result":"ok","left":9}'::jsonb,
  'a real code is accepted as typed on paper (lower case, with its hyphen), and nine are left'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000a1', (select code from _codes where gen = 1 and n = 1)), 'invalid',
  'RC-I3 — the same code does not spend twice'
);

select is(
  (select count(*)::int from public.recovery_code where used_at is not null), 1,
  'and one code is spent'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000b1', (select code from _codes where gen = 1 and n = 2)), 'invalid',
  'a code is no use to another account (the database''s half; the token decides the account in the edge function)'
);

select is(
  (select count(*)::int from public.recovery_code where used_at is null and retired_at is null), 9,
  'and that attempt spent nothing of the holder''s'
);

-- ============================================== making another set retires the rest of the first (4)

set local role authenticated;
set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ insert into _codes select 2, ord, c from unnest(public.generate_recovery_codes()) with ordinality as t(c, ord) $q$,
  'a person makes a new set'
);

reset role;

select is(
  (select count(*)::int from public.recovery_code where used_at is null and retired_at is null), 10,
  'RC-I3 — there are ten live codes, not nineteen: the new set retired what was left of the old'
);

select is(
  (select count(*)::int from public.recovery_code where retired_at is not null), 9,
  'RC-I3 — the nine unspent codes of the first set are retired, and the spent one stays spent'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000a1', (select code from _codes where gen = 1 and n = 3)), 'invalid',
  'RC-I3 — a retired code cannot be spent'
);

-- ============================================== the limit (9)

select is(
  public.spend_recovery_code('ce200000-0000-4000-8000-0000000000a1', (select code from _codes where gen = 2 and n = 1)), '{"result":"ok","left":9}'::jsonb,
  'a right code is accepted, and clears the count of wrong ones so far (three)'
);

select is(
  (select array_agg(public.spend_recovery_code('ce200000-0000-4000-8000-0000000000a1', 'ZZZZZZZZZZ') ->> 'remaining' order by g) from generate_series(1, 4) g),
  array['4', '3', '2', '1'],
  'RC-I6 — four wrong codes in a row are refused and counted, and the count began again from the right one'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000a1', 'ZZZZZZZZZZ'), 'locked',
  'RC-I6 — the fifth locks the account'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000a1', (select code from _codes where gen = 2 and n = 2)), 'locked',
  'RC-I6 — and while it is locked even a right code is refused'
);

select is(
  (select locked_until > now() + interval '59 minutes' from public.recovery_throttle where user_account_id = 'de200000-0000-4000-8000-0000000000a1'), true,
  'for an hour'
);

update public.recovery_throttle set locked_until = now() - interval '1 minute' where user_account_id = 'de200000-0000-4000-8000-0000000000a1';

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000a1', (select code from _codes where gen = 2 and n = 2)), 'ok',
  'RC-I6 — when the hour is over, a right code is accepted again'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000b1', 'ZZZZZZZZZZ'), 'invalid',
  'another account''s count is its own: the holder''s lock did not lock the stranger'
);

update public.recovery_throttle
   set failures = 2, window_started_at = now() - interval '16 minutes'
 where user_account_id = 'de200000-0000-4000-8000-0000000000a1';

select is(
  (select array_agg(public.spend_recovery_code('ce200000-0000-4000-8000-0000000000a1', 'ZZZZZZZZZZ') ->> 'remaining' order by g) from generate_series(1, 4) g),
  array['4', '3', '2', '1'],
  'RC-I6 — wrong codes older than fifteen minutes are forgotten: two then four is not six'
);

select is(
  pg_temp.spend('ce200000-0000-4000-8000-0000000000a1', (select code from _codes where gen = 2 and n = 3)), 'ok',
  'and a right code after them is accepted, which clears the count'
);

-- ============================================== who is told (7)
--
-- Written so far, for the holder (one household): made 2; used 4 (gen 1 n1, gen 2 n1, n2, n3); wrong 3 + 5 + 4 = 12 (the fifth, which locked,
-- is counted; the refusal during the lock is not written); locked 1.

select is(
  (select count(*)::int from public.audit_log
    where entity = 'recovery_event' and entity_id = 'de200000-0000-4000-8000-0000000000a1' and after ->> 'event' = 'recovery_codes_generated'), 2,
  'RC-I5 — making a set is written down, once for each time'
);

select is(
  (select count(*)::int from public.audit_log
    where entity = 'recovery_event' and entity_id = 'de200000-0000-4000-8000-0000000000a1' and after ->> 'event' = 'recovery_code_used'), 4,
  'RC-I5 — and each spend'
);

select is(
  (select count(*)::int from public.audit_log
    where entity = 'recovery_event' and entity_id = 'de200000-0000-4000-8000-0000000000a1' and after ->> 'event' = 'recovery_code_refused'), 12,
  'RC-I5 — and each wrong code, up to and including the one that locked the account'
);

select is(
  (select count(*)::int from public.audit_log
    where entity = 'recovery_event' and entity_id = 'de200000-0000-4000-8000-0000000000a1' and after ->> 'event' = 'recovery_locked'), 1,
  'RC-I5 — and the lock'
);

select is_empty(
  $q$ select a.id from public.audit_log a join _codes c on position(c.code in a.after::text) > 0 where a.entity in ('recovery_event', 'recovery_code') $q$,
  'no audit row holds a code (half of the audit rule; the notice made from the rows is a later part)'
);

select is(
  (select count(*)::int from public.audit_log where entity = 'recovery_code' and (after ? 'code_hash' or before ? 'code_hash')), 0,
  'and the table''s own audit rows hold no hash'
);

select is(
  (select count(*) > 0 from public.audit_log where entity = 'recovery_code' and action = 'insert'), true,
  'though the table is audited'
);

-- ============================================== and who may read it (4)

set local role authenticated;
set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.audit_log where entity = 'recovery_event' and after ->> 'event' = 'recovery_code_used'), 4,
  'RC-I5 — the person it is about reads it'
);

set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a2';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.audit_log where entity = 'recovery_event' and after ->> 'event' = 'recovery_code_used'), 4,
  'RC-I5 — an owner of the household reads it'
);

set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a3';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a3","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.audit_log where entity = 'recovery_event'), 0,
  'RC-I5 — a partner of the household, who reads its other audit rows, does not read it'
);

set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000b1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.audit_log where entity = 'recovery_event' and entity_id = 'de200000-0000-4000-8000-0000000000a1'), 0,
  'RC-I5 — and a stranger reads none of the holder''s'
);

reset role;

-- ============================================== retiring (3)

set local role authenticated;
set local request.jwt.claim.sub to 'ce200000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal1"}';

select throws_ok(
  $q$ select public.retire_recovery_codes() $q$,
  '42501'::char(5), null::text,
  'a password alone cannot retire a set'
);

set local request.jwt.claims   to '{"sub":"ce200000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select is(
  public.retire_recovery_codes(), 7,
  'leaving the codes screen without the tick retires what is left of the set: the seven not yet spent'
);

reset role;

select is(
  (select count(*)::int from public.recovery_code where used_at is null and retired_at is null), 0,
  'and the person has none, so the next sign-in offers a new set'
);

-- ============================================== the table refuses (3)

select throws_ok(
  $q$ update public.recovery_code set code_hash = 'x' where used_at is not null $q$,
  '22023'::char(5), null::text,
  'RC-I4 — a hash cannot be rewritten, by anybody'
);

select throws_ok(
  $q$ update public.recovery_code set used_at = null where used_at is not null $q$,
  '22023'::char(5), null::text,
  'RC-I3 — a spent code cannot be un-spent'
);

select throws_ok(
  $q$ update public.recovery_code set retired_at = now() where used_at is not null $q$,
  '23514'::char(5), null::text,
  'RC-I3 — and a spent code cannot also be retired'
);

select * from finish();
rollback;
