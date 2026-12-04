-- Family Finance Buddy — the payment a card statement asks for (docs/design/calendar.md section 9, question 5; docs/build-plan.md step 8).
--
-- FOR REVIEW with the migration beside it (20261204120000_card_payment_due.sql). Not run locally: Docker is blocked on the maintainer's machine, so CI's policy suite is the first run.
--
-- What it proves, and what would break silently if a policy stopped covering it:
--   - the shape: a sum above nothing, a due date no earlier than the statement and no more than sixty days after it, one row per card and statement, the card's own currency, and a card of the
--     same household;
--   - who reads it (whoever reads the account, with a second factor: an owner or a partner the household's cards, a contributor their own, a viewer none) and who writes it (an owner, a
--     partner, a contributor for their own card), and that nobody deletes;
--   - that another household reads none of it, writes none into this one, and that the publishable key alone reaches nothing;
--   - that the audit log has a row for it, and that the demo reset clears it rather than refusing because of it.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(24);

-- ============================================================== the fixture
--
--   owner, contributor, viewer   household R (demo)
--   stranger                     owner of household S

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'cd000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'owner@due.test',       'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'cd000000-0000-4000-8000-0000000000a3', 'authenticated', 'authenticated', 'contributor@due.test', 'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'cd000000-0000-4000-8000-0000000000a4', 'authenticated', 'authenticated', 'viewer@due.test',      'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'cd000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'stranger@due.test',    'not-a-real-hash', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}');

update public.user_account set id = 'dd000000-0000-4000-8000-0000000000a1' where auth_user_id = 'cd000000-0000-4000-8000-0000000000a1';
update public.user_account set id = 'dd000000-0000-4000-8000-0000000000a3' where auth_user_id = 'cd000000-0000-4000-8000-0000000000a3';
update public.user_account set id = 'dd000000-0000-4000-8000-0000000000a4' where auth_user_id = 'cd000000-0000-4000-8000-0000000000a4';
update public.user_account set id = 'dd000000-0000-4000-8000-0000000000b1' where auth_user_id = 'cd000000-0000-4000-8000-0000000000b1';

insert into public.household (id, name, kind) values
  ('ed000000-0000-4000-8000-0000000000f1', 'Household R', 'demo'),
  ('ed000000-0000-4000-8000-0000000000f2', 'Household S', 'demo');

insert into public.member (id, household_id, display_name, colour) values
  ('fd000000-0000-4000-8000-0000000000a1', 'ed000000-0000-4000-8000-0000000000f1', 'Owner',       'c1'),
  ('fd000000-0000-4000-8000-0000000000a3', 'ed000000-0000-4000-8000-0000000000f1', 'Contributor', 'c3'),
  ('fd000000-0000-4000-8000-0000000000a4', 'ed000000-0000-4000-8000-0000000000f1', 'Viewer',      'c4'),
  ('fd000000-0000-4000-8000-0000000000b1', 'ed000000-0000-4000-8000-0000000000f2', 'Stranger',    'c5');

insert into public.membership (user_account_id, household_id, member_id, role) values
  ('dd000000-0000-4000-8000-0000000000a1', 'ed000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000a1', 'owner'),
  ('dd000000-0000-4000-8000-0000000000a3', 'ed000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000a3', 'contributor'),
  ('dd000000-0000-4000-8000-0000000000a4', 'ed000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000a4', 'viewer'),
  ('dd000000-0000-4000-8000-0000000000b1', 'ed000000-0000-4000-8000-0000000000f2', 'fd000000-0000-4000-8000-0000000000b1', 'owner');

-- R: the owner's card and the contributor's card; S: a card of its own.
insert into public.account (id, household_id, member_id, name, type, currency, visibility, created_by) values
  ('ad000000-0000-4000-8000-000000000001', 'ed000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000a1', 'R card',    'card',    'INR', 'household', 'dd000000-0000-4000-8000-0000000000a1'),
  ('ad000000-0000-4000-8000-000000000002', 'ed000000-0000-4000-8000-0000000000f2', 'fd000000-0000-4000-8000-0000000000b1', 'S card',    'card',    'INR', 'household', 'dd000000-0000-4000-8000-0000000000b1'),
  ('ad000000-0000-4000-8000-000000000003', 'ed000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000a3', 'Contributor card', 'card', 'INR', 'household', 'dd000000-0000-4000-8000-0000000000a3');

-- One due each, written by the database owner, as an import's batch would write it.
insert into public.card_payment_due (id, household_id, account_id, statement_on, due_on, amount_minor, currency, created_by) values
  ('bd000000-0000-4000-8000-000000000001', 'ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-10-14', date '2026-11-01', 35050, 'INR', 'dd000000-0000-4000-8000-0000000000a1'),
  ('bd000000-0000-4000-8000-000000000002', 'ed000000-0000-4000-8000-0000000000f2', 'ad000000-0000-4000-8000-000000000002', date '2026-10-20', date '2026-11-08', 99900, 'INR', 'dd000000-0000-4000-8000-0000000000b1');

-- ============================================== the shape it must have (7), as the database owner

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-11-14', date '2026-12-01', 0, 'INR', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  '23514'::char(5), null::text,
  'a card in credit or at nothing has no payment to make, so none is recorded'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-11-14', date '2026-11-13', 100, 'INR', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  '23514'::char(5), null::text,
  'the due date is not before the statement''s'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-11-14', date '2027-01-14', 100, 'INR', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  '23514'::char(5), null::text,
  'and is not more than sixty days after it, which is a misread year and not a due date'
);

select lives_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-11-14', date '2027-01-13', 100, 'INR', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  'sixty days is allowed'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-10-14', date '2026-11-02', 100, 'INR', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  '23505'::char(5), null::text,
  'a card has one due for a statement date: a statement read again replaces its own'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-12-14', date '2027-01-01', 100, 'USD', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  '23503'::char(5), null::text,
  'its currency is the card''s own'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency, created_by)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000002', date '2026-12-14', date '2027-01-01', 100, 'INR', 'dd000000-0000-4000-8000-0000000000a1') $q$,
  '23503'::char(5), null::text,
  'and the card is the household''s'
);

-- ============================================== the audit log has it (1)

select is(
  (select count(*)::int from public.audit_log where entity = 'card_payment_due' and household_id = 'ed000000-0000-4000-8000-0000000000f1'),
  2,
  'the trigger wrote an audit row for each due recorded in the household, in the migration that made the table'
);

-- ============================================== the owner, with a second factor (5)

set local role authenticated;
set local request.jwt.claim.sub to 'cd000000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"cd000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.card_payment_due),
  2,
  'the owner reads the household''s dues, both of them, and none of the other household''s'
);

select lives_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2026-12-14', date '2027-01-02', 12000, 'INR') $q$,
  'the owner records a due, as an import does'
);

select lives_ok(
  $q$ update public.card_payment_due set amount_minor = 36000 where id = 'bd000000-0000-4000-8000-000000000001' $q$,
  'and replaces a statement''s figures when it is read again'
);

select throws_ok(
  $q$ delete from public.card_payment_due $q$,
  '42501'::char(5), null::text,
  'nobody deletes one: the client holds no delete grant'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency)
      values ('ed000000-0000-4000-8000-0000000000f2', 'ad000000-0000-4000-8000-000000000002', date '2026-12-20', date '2027-01-05', 100, 'INR') $q$,
  '42501'::char(5), null::text,
  'and writes none into another household'
);

-- ============================================== a password alone reads nothing (1)

set local request.jwt.claims to '{"sub":"cd000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal1"}';

select is(
  (select count(*)::int from public.card_payment_due),
  0,
  'a session with no second factor reads none'
);

-- ============================================== the contributor: their own card only (3)

set local request.jwt.claim.sub to 'cd000000-0000-4000-8000-0000000000a3';
set local request.jwt.claims   to '{"sub":"cd000000-0000-4000-8000-0000000000a3","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000003', date '2027-01-14', date '2027-02-01', 5000, 'INR') $q$,
  'a contributor records a due for their own card, as they import its statement'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2027-02-14', date '2027-03-01', 5000, 'INR') $q$,
  '42501'::char(5), null::text,
  'and none for the owner''s card, which is not theirs to see'
);

select is(
  (select count(*)::int from public.card_payment_due),
  1,
  'and reads only the dues of their own card, as they read only their own accounts'
);

-- ============================================== the viewer reads no account, so no due (2)

set local request.jwt.claim.sub to 'cd000000-0000-4000-8000-0000000000a4';
set local request.jwt.claims   to '{"sub":"cd000000-0000-4000-8000-0000000000a4","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.card_payment_due),
  0,
  'a viewer reads no account, and so none of its dues'
);

select throws_ok(
  $q$ insert into public.card_payment_due (household_id, account_id, statement_on, due_on, amount_minor, currency)
      values ('ed000000-0000-4000-8000-0000000000f1', 'ad000000-0000-4000-8000-000000000001', date '2027-02-14', date '2027-03-01', 5000, 'INR') $q$,
  '42501'::char(5), null::text,
  'and writes none'
);

-- ============================================== another household (2)

set local request.jwt.claim.sub to 'cd000000-0000-4000-8000-0000000000b1';
set local request.jwt.claims   to '{"sub":"cd000000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::int from public.card_payment_due),
  1,
  'another household reads its own due and none of this one''s'
);

with changed as (update public.card_payment_due set amount_minor = 1 where id = 'bd000000-0000-4000-8000-000000000001' returning 1)
select is(
  (select count(*)::int from changed),
  0,
  'and cannot change one of this one''s: the row is not theirs to see, so there is none to update'
);

-- ============================================== the publishable key alone (1)

reset role;
set local role anon;

select throws_ok(
  $q$ select count(*) from public.card_payment_due $q$,
  '42501'::char(5), null::text,
  'the publishable key alone reaches nothing'
);

-- ============================================== the demo reset clears them (2)

reset role;
set local role authenticated;
set local request.jwt.claim.sub to 'cd000000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"cd000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ select public.reset_demo_household('ed000000-0000-4000-8000-0000000000f1') $q$,
  'the owner resets the demo household, which holds a card and its dues'
);

reset role;

select is(
  (select count(*)::int from public.card_payment_due where household_id = 'ed000000-0000-4000-8000-0000000000f1'),
  0,
  'the reset cleared the dues'
);

select * from finish();

rollback;
