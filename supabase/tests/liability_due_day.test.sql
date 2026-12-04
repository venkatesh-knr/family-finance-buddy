-- Family Finance Buddy — a loan's due day (docs/design/calendar.md section 9, question 4).
--
-- FOR REVIEW with the migration beside it (20261205120000_liability_due_day.sql). Not run locally: Docker is blocked on the maintainer's machine, so CI's policy suite is the first run.
--
-- What it proves:
--   - the shape: a day from 1 to 31, or none, and nothing else (a day of 0, of 32 and a day below 1 are refused);
--   - that the column follows the loan's own policies and no new one: an owner sets it, a viewer cannot, and a stranger's household cannot see or set it.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(9);

-- ============================================================== the fixture
--
--   owner, viewer   household R (demo)
--   stranger        owner of household S

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'ce000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'owner@dueday.test',    'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'ce000000-0000-4000-8000-0000000000a4', 'authenticated', 'authenticated', 'viewer@dueday.test',   'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'ce000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'stranger@dueday.test', 'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}');

update public.user_account set id = 'de000000-0000-4000-8000-0000000000a1' where auth_user_id = 'ce000000-0000-4000-8000-0000000000a1';
update public.user_account set id = 'de000000-0000-4000-8000-0000000000a4' where auth_user_id = 'ce000000-0000-4000-8000-0000000000a4';
update public.user_account set id = 'de000000-0000-4000-8000-0000000000b1' where auth_user_id = 'ce000000-0000-4000-8000-0000000000b1';

insert into public.household (id, name, kind) values
  ('ee000000-0000-4000-8000-0000000000f1', 'Household R', 'demo'),
  ('ee000000-0000-4000-8000-0000000000f2', 'Household S', 'demo');

insert into public.member (id, household_id, display_name, colour) values
  ('fe000000-0000-4000-8000-0000000000a1', 'ee000000-0000-4000-8000-0000000000f1', 'Owner',    'c1'),
  ('fe000000-0000-4000-8000-0000000000a4', 'ee000000-0000-4000-8000-0000000000f1', 'Viewer',   'c4'),
  ('fe000000-0000-4000-8000-0000000000b1', 'ee000000-0000-4000-8000-0000000000f2', 'Stranger', 'c5');

insert into public.membership (user_account_id, household_id, member_id, role) values
  ('de000000-0000-4000-8000-0000000000a1', 'ee000000-0000-4000-8000-0000000000f1', 'fe000000-0000-4000-8000-0000000000a1', 'owner'),
  ('de000000-0000-4000-8000-0000000000a4', 'ee000000-0000-4000-8000-0000000000f1', 'fe000000-0000-4000-8000-0000000000a4', 'viewer'),
  ('de000000-0000-4000-8000-0000000000b1', 'ee000000-0000-4000-8000-0000000000f2', 'fe000000-0000-4000-8000-0000000000b1', 'owner');

insert into public.liability (id, household_id, name, kind, currency, due_day) values
  ('be000000-0000-4000-8000-000000000001', 'ee000000-0000-4000-8000-0000000000f1', 'R home loan', 'home_loan', 'INR', 5),
  ('be000000-0000-4000-8000-000000000002', 'ee000000-0000-4000-8000-0000000000f2', 'S home loan', 'home_loan', 'INR', 9);

-- ============================================== the shape (4), as the database owner

select throws_ok(
  $q$ update public.liability set due_day = 0 where id = 'be000000-0000-4000-8000-000000000001' $q$,
  '23514'::char(5), null::text,
  'a day below the first is refused'
);

select throws_ok(
  $q$ update public.liability set due_day = 32 where id = 'be000000-0000-4000-8000-000000000001' $q$,
  '23514'::char(5), null::text,
  'and a day above the thirty-first'
);

select lives_ok(
  $q$ update public.liability set due_day = 31 where id = 'be000000-0000-4000-8000-000000000001' $q$,
  'the thirty-first is a day (a short month uses its last)'
);

select lives_ok(
  $q$ update public.liability set due_day = null where id = 'be000000-0000-4000-8000-000000000001' $q$,
  'and none is allowed: a loan nobody has given a day has no event'
);

-- ============================================== who reads and sets it (5)

set local role authenticated;
set local request.jwt.claim.sub to 'ce000000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ update public.liability set due_day = 12 where id = 'be000000-0000-4000-8000-000000000001' $q$,
  'an owner sets the day of the household''s loan'
);

select is(
  (select due_day::int from public.liability where id = 'be000000-0000-4000-8000-000000000001'),
  12,
  'and reads it back'
);

select is(
  (select count(*)::int from public.liability where id = 'be000000-0000-4000-8000-000000000002'),
  0,
  'and reads none of another household''s loans'
);

set local request.jwt.claim.sub to 'ce000000-0000-4000-8000-0000000000a4';
set local request.jwt.claims   to '{"sub":"ce000000-0000-4000-8000-0000000000a4","role":"authenticated","aal":"aal2"}';

update public.liability set due_day = 20 where id = 'be000000-0000-4000-8000-000000000001';

reset role;

select is(
  (select due_day::int from public.liability where id = 'be000000-0000-4000-8000-000000000001'),
  12,
  'a viewer''s attempt to move the day changes nothing'
);

set local role authenticated;
set local request.jwt.claim.sub to 'ce000000-0000-4000-8000-0000000000b1';
set local request.jwt.claims   to '{"sub":"ce000000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}';

update public.liability set due_day = 25 where id = 'be000000-0000-4000-8000-000000000001';

reset role;

select is(
  (select due_day::int from public.liability where id = 'be000000-0000-4000-8000-000000000001'),
  12,
  'and a stranger''s changes nothing either'
);

select * from finish();
rollback;
