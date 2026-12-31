-- famfinast — the holdings export record (20261226120000_holdings_export.sql).
--
-- What it proves (IV-I7):
--   - it records only the caller, under their own member, with counts and no figure or name;
--   - a password alone records nothing, a household the caller is not in records nothing, and anon cannot call it;
--   - the row is read by that member and by nobody else, the household's owner included;
--   - counts that are not counts are refused.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(14);

-- contributor C and owner O in household R; stranger S owns household T.
insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'c1300000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'contributor@export.test', '', now(), now(), now(), '{}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'c1300000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'owner@export.test',       '', now(), now(), now(), '{}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'c1300000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'stranger@export.test',    '', now(), now(), now(), '{}', '{}');

update public.user_account set id = 'd1300000-0000-4000-8000-0000000000a1' where auth_user_id = 'c1300000-0000-4000-8000-0000000000a1';
update public.user_account set id = 'd1300000-0000-4000-8000-0000000000a2' where auth_user_id = 'c1300000-0000-4000-8000-0000000000a2';
update public.user_account set id = 'd1300000-0000-4000-8000-0000000000b1' where auth_user_id = 'c1300000-0000-4000-8000-0000000000b1';

insert into public.household (id, name, kind) values
  ('e1300000-0000-4000-8000-0000000000f1', 'Household R', 'demo'),
  ('e1300000-0000-4000-8000-0000000000f2', 'Household T', 'demo');

insert into public.member (id, household_id, display_name, colour) values
  ('f1300000-0000-4000-8000-0000000000a1', 'e1300000-0000-4000-8000-0000000000f1', 'Contributor', 'c1'),
  ('f1300000-0000-4000-8000-0000000000a2', 'e1300000-0000-4000-8000-0000000000f1', 'Owner',       'c2'),
  ('f1300000-0000-4000-8000-0000000000b1', 'e1300000-0000-4000-8000-0000000000f2', 'Stranger',    'c5');

insert into public.membership (user_account_id, household_id, member_id, role) values
  ('d1300000-0000-4000-8000-0000000000a1', 'e1300000-0000-4000-8000-0000000000f1', 'f1300000-0000-4000-8000-0000000000a1', 'contributor'),
  ('d1300000-0000-4000-8000-0000000000a2', 'e1300000-0000-4000-8000-0000000000f1', 'f1300000-0000-4000-8000-0000000000a2', 'owner'),
  ('d1300000-0000-4000-8000-0000000000b1', 'e1300000-0000-4000-8000-0000000000f2', 'f1300000-0000-4000-8000-0000000000b1', 'owner');

select ok(
  not has_function_privilege('anon', 'public.record_holdings_export(uuid, integer, integer, integer)', 'execute'),
  'anon cannot call it'
);

set local role authenticated;
set local request.jwt.claim.sub to 'c1300000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"c1300000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal1"}';

select throws_ok(
  $q$ select public.record_holdings_export('e1300000-0000-4000-8000-0000000000f1', 1, 2, 3) $q$,
  '42501', null, 'a password alone records nothing'
);

set local request.jwt.claims to '{"sub":"c1300000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select throws_ok(
  $q$ select public.record_holdings_export('e1300000-0000-4000-8000-0000000000f2', 1, 2, 3) $q$,
  '42501', null, 'a household the caller is not in records nothing'
);
select throws_ok(
  $q$ select public.record_holdings_export('e1300000-0000-4000-8000-0000000000f1', -1, 0, 0) $q$,
  '22023', null, 'a negative count is refused'
);
select throws_ok(
  $q$ select public.record_holdings_export('e1300000-0000-4000-8000-0000000000f1', 0, null, 0) $q$,
  '22023', null, 'a missing count is refused'
);
select lives_ok(
  $q$ select public.record_holdings_export('e1300000-0000-4000-8000-0000000000f1', 6, 3, 2) $q$,
  'IV-I7 — a contributor records their own export'
);

select is(
  (select count(*)::integer from public.audit_log where entity = 'holdings_export'),
  1, 'the member reads their own row'
);
select is(
  (select member_id from public.audit_log where entity = 'holdings_export'),
  'f1300000-0000-4000-8000-0000000000a1'::uuid, 'it is under the caller''s own member'
);
select is(
  (select actor from public.audit_log where entity = 'holdings_export'),
  'c1300000-0000-4000-8000-0000000000a1'::uuid, 'the actor is the caller'
);
select is(
  (select action || ' ' || visibility from public.audit_log where entity = 'holdings_export'),
  'read personal', 'it is a personal read'
);
select is(
  (select after from public.audit_log where entity = 'holdings_export'),
  '{"event": "holdings_exported", "stocks": 6, "mutual_funds": 3, "etfs": 2}'::jsonb, 'IV-I7 — it holds counts and nothing else'
);

set local request.jwt.claim.sub to 'c1300000-0000-4000-8000-0000000000a2';
set local request.jwt.claims   to '{"sub":"c1300000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::integer from public.audit_log where entity = 'holdings_export'),
  0, 'IV-I7 — the household''s owner does not read it'
);

set local request.jwt.claim.sub to 'c1300000-0000-4000-8000-0000000000b1';
set local request.jwt.claims   to '{"sub":"c1300000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}';

select is(
  (select count(*)::integer from public.audit_log where entity = 'holdings_export'),
  0, 'another household does not read it'
);
select throws_ok(
  $q$ insert into public.audit_log (household_id, actor, entity, entity_id, action, after, visibility)
      values ('e1300000-0000-4000-8000-0000000000f2', 'c1300000-0000-4000-8000-0000000000b1', 'holdings_export',
              'f1300000-0000-4000-8000-0000000000b1', 'read', '{}', 'personal') $q$,
  '42501', null, 'no client writes the log directly'
);

reset role;

select * from finish();

rollback;
