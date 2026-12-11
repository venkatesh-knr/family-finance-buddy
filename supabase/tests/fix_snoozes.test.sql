-- Family Finance Buddy — what a person has put off on the To fix list (docs/roadmap.md slice 4.8).
--
-- FOR REVIEW with the migration beside it (20261211130000_fix_snoozes.sql). Not run locally: Docker is blocked on the maintainer's machine; CI runs it.
--
-- What it proves:
--   - the shape: an object and nothing else, and not a large one;
--   - that a person sets their own snoozes and reads them back, and changes nobody else's (the existing own-row policy, no new one);
--   - that the grant stays by column: a person still cannot rewrite their own email through the update grant.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(8);

insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'ce100000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'first@snooze.test',  '', now(), now(), now(), '{}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'ce100000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'second@snooze.test', '', now(), now(), now(), '{}', '{}');

-- ============================================== the shape (3), as the database owner

select throws_ok(
  $q$ update public.user_account set fix_snoozes = '[]'::jsonb where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1' $q$,
  '23514'::char(5), null::text,
  'an array is refused'
);

select throws_ok(
  $q$ update public.user_account set fix_snoozes = to_jsonb(repeat('x', 9000)) where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1' $q$,
  '23514'::char(5), null::text,
  'and a string is refused'
);

select throws_ok(
  $q$ update public.user_account set fix_snoozes = jsonb_build_object('k', repeat('x', 9000)) where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1' $q$,
  '23514'::char(5), null::text,
  'and an object too large to be a list of snoozes is refused'
);

-- ============================================== who sets and reads it (5)

set local role authenticated;
set local request.jwt.claim.sub to 'ce100000-0000-4000-8000-0000000000a1';
set local request.jwt.claims   to '{"sub":"ce100000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2"}';

select lives_ok(
  $q$ update public.user_account set fix_snoozes = '{"old-price:3fa1c2d4":"2026-12-18T06:00:00.000Z"}'::jsonb where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1' $q$,
  'a person puts an item off, on their own row'
);

select is(
  (select fix_snoozes ->> 'old-price:3fa1c2d4' from public.user_account),
  '2026-12-18T06:00:00.000Z',
  'and reads it back, and reads only their own row'
);

select throws_ok(
  $q$ update public.user_account set email = 'changed@snooze.test' where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1' $q$,
  '42501'::char(5), null::text,
  'the update grant is still by column: nothing else on the row can be rewritten through it'
);

set local request.jwt.claim.sub to 'ce100000-0000-4000-8000-0000000000a2';
set local request.jwt.claims   to '{"sub":"ce100000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal2"}';

update public.user_account set fix_snoozes = '{"old-price:3fa1c2d4":"2030-01-01T00:00:00.000Z"}'::jsonb
 where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1';

reset role;

select is(
  (select fix_snoozes ->> 'old-price:3fa1c2d4' from public.user_account where auth_user_id = 'ce100000-0000-4000-8000-0000000000a1'),
  '2026-12-18T06:00:00.000Z',
  'another person''s attempt to change it changes nothing'
);

select is(
  (select fix_snoozes::text from public.user_account where auth_user_id = 'ce100000-0000-4000-8000-0000000000a2'),
  '{}',
  'and the other person''s own snoozes start empty'
);

select * from finish();
rollback;
