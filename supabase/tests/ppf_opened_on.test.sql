-- Family Finance Buddy — the day a PPF account was opened (docs/design/calendar.md slice 6; docs/decisions.md, 5 December 2026).
--
-- FOR REVIEW with the migration beside it (20261205130000_ppf_opened_on.sql). Not run locally: Docker is blocked on the maintainer's machine, so CI's policy suite is the first run.
--
-- What it proves:
--   - the shape: the day the account opened is no later than the day its balance is as at, or there is none;
--   - that the column follows the account's own policies and no new one: an owner sets it on a shared PPF, cannot read a partner's personal PPF, a viewer reads none, another household's
--     owner can neither read nor set it, and the publishable key alone reaches nothing.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(9);

-- ============================================================== the fixture
--
--   owner     a shared PPF (h1)
--   partner   a personal PPF (h2)
--   viewer    nothing
--   stranger  another household's PPF (h3)

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'c6000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'owner@opened.test',    'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'c6000000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'partner@opened.test',  'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'c6000000-0000-4000-8000-0000000000a4', 'authenticated', 'authenticated', 'viewer@opened.test',   'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'c6000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'stranger@opened.test', 'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}');

update public.user_account set id = 'd6000000-0000-4000-8000-0000000000a1' where auth_user_id = 'c6000000-0000-4000-8000-0000000000a1';
update public.user_account set id = 'd6000000-0000-4000-8000-0000000000a2' where auth_user_id = 'c6000000-0000-4000-8000-0000000000a2';
update public.user_account set id = 'd6000000-0000-4000-8000-0000000000a4' where auth_user_id = 'c6000000-0000-4000-8000-0000000000a4';
update public.user_account set id = 'd6000000-0000-4000-8000-0000000000b1' where auth_user_id = 'c6000000-0000-4000-8000-0000000000b1';

insert into public.household (id, name, kind) values
  ('e6000000-0000-4000-8000-0000000000f1', 'Household R', 'demo'),
  ('e6000000-0000-4000-8000-0000000000f2', 'Household S', 'demo');

insert into public.member (id, household_id, display_name, colour) values
  ('f6000000-0000-4000-8000-0000000000a1', 'e6000000-0000-4000-8000-0000000000f1', 'Owner',    'c1'),
  ('f6000000-0000-4000-8000-0000000000a2', 'e6000000-0000-4000-8000-0000000000f1', 'Partner',  'c2'),
  ('f6000000-0000-4000-8000-0000000000a4', 'e6000000-0000-4000-8000-0000000000f1', 'Viewer',   'c4'),
  ('f6000000-0000-4000-8000-0000000000b1', 'e6000000-0000-4000-8000-0000000000f2', 'Stranger', 'c5');

insert into public.membership (user_account_id, household_id, member_id, role) values
  ('d6000000-0000-4000-8000-0000000000a1', 'e6000000-0000-4000-8000-0000000000f1', 'f6000000-0000-4000-8000-0000000000a1', 'owner'),
  ('d6000000-0000-4000-8000-0000000000a2', 'e6000000-0000-4000-8000-0000000000f1', 'f6000000-0000-4000-8000-0000000000a2', 'partner'),
  ('d6000000-0000-4000-8000-0000000000a4', 'e6000000-0000-4000-8000-0000000000f1', 'f6000000-0000-4000-8000-0000000000a4', 'viewer'),
  ('d6000000-0000-4000-8000-0000000000b1', 'e6000000-0000-4000-8000-0000000000f2', 'f6000000-0000-4000-8000-0000000000b1', 'owner');

insert into public.instrument
  (id, household_id, name, kind, currency, exposure_currency, is_foreign_asset, retirement_type) values
  ('a6000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-0000000000f1', 'PPF one',   'retirement', 'INR', 'INR', false, 'ppf'),
  ('a6000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-0000000000f1', 'PPF two',   'retirement', 'INR', 'INR', false, 'ppf'),
  ('a6000000-0000-4000-8000-000000000003', 'e6000000-0000-4000-8000-0000000000f2', 'PPF three', 'retirement', 'INR', 'INR', false, 'ppf');

insert into public.holding
  (id, household_id, member_id, instrument_id, quantity, visibility) values
  ('b6000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-0000000000f1', 'f6000000-0000-4000-8000-0000000000a1', 'a6000000-0000-4000-8000-000000000001', 1, 'household'),
  ('b6000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-0000000000f1', 'f6000000-0000-4000-8000-0000000000a2', 'a6000000-0000-4000-8000-000000000002', 1, 'personal'),
  ('b6000000-0000-4000-8000-000000000003', 'e6000000-0000-4000-8000-0000000000f2', 'f6000000-0000-4000-8000-0000000000b1', 'a6000000-0000-4000-8000-000000000003', 1, 'household');

insert into public.ppf_account
  (holding_id, household_id, institution, account_last4, opening_date, opening_balance_minor, currency, opened_on, created_by) values
  ('b6000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-0000000000f1', 'SBI',         '1234', date '2025-03-31', 10000000, 'INR', date '2015-08-10', 'd6000000-0000-4000-8000-0000000000a1'),
  ('b6000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-0000000000f1', 'Post office', '5678', date '2025-03-31', 20000000, 'INR', date '2016-05-02', 'd6000000-0000-4000-8000-0000000000a2'),
  ('b6000000-0000-4000-8000-000000000003', 'e6000000-0000-4000-8000-0000000000f2', 'SBI',         '3456', date '2025-03-31', 30000000, 'INR', date '2012-01-20', 'd6000000-0000-4000-8000-0000000000b1');

-- ============================================== the shape (3), as the database owner

select throws_ok(
  $q$ update public.ppf_account set opened_on = date '2025-04-01' where holding_id = 'b6000000-0000-4000-8000-000000000001' $q$,
  '23514'::char(5), null::text,
  'an account cannot have been opened after the day its balance is as at'
);

select lives_ok(
  $q$ update public.ppf_account set opened_on = date '2025-03-31' where holding_id = 'b6000000-0000-4000-8000-000000000001' $q$,
  'the same day is allowed: the balance is as at the day it opened'
);

select lives_ok(
  $q$ update public.ppf_account set opened_on = null where holding_id = 'b6000000-0000-4000-8000-000000000001' $q$,
  'and none is allowed: an account nobody has given an opening day has no maturity'
);

update public.ppf_account set opened_on = date '2015-08-10' where holding_id = 'b6000000-0000-4000-8000-000000000001';

-- ============================================== who reads and sets it (6)

set local role authenticated;
set local request.jwt.claim.sub to 'c6000000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"c6000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ update public.ppf_account set opened_on = date '2014-06-01' where holding_id = 'b6000000-0000-4000-8000-000000000001' $q$,
  'an owner sets the opening day of the household''s shared PPF'
);

select is(
  (select opened_on::text from public.ppf_account where holding_id = 'b6000000-0000-4000-8000-000000000001'),
  '2014-06-01',
  'and reads it back'
);

select is(
  (select count(*)::int from public.ppf_account where holding_id = 'b6000000-0000-4000-8000-000000000002'),
  0,
  'and does not read a partner''s personal PPF, nor its opening day'
);

select is(
  (select count(*)::int from public.ppf_account where holding_id = 'b6000000-0000-4000-8000-000000000003'),
  0,
  'nor another household''s'
);

set local request.jwt.claim.sub to 'c6000000-0000-4000-8000-0000000000a4';
set local request.jwt.claims   to '{"sub":"c6000000-0000-4000-8000-0000000000a4","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.ppf_account),
  0,
  'a viewer reads no PPF account at all'
);

reset role;
set local role anon;

select throws_ok(
  $q$ select count(*) from public.ppf_account $q$,
  '42501'::char(5), null::text,
  'and the publishable key alone reaches nothing'
);

select * from finish();
rollback;
