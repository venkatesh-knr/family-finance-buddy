-- famfinast — the backup role (supabase/migrations/20261211120000_backup_reader.sql; docs/roadmap.md 4.5).
--
-- backup_reader is the one role that deliberately bypasses row-level security, so these tests are about
-- what it must NOT be able to do as much as what it must: it reads every table, including one added next
-- month, and writes nothing, changes nothing and belongs to nothing.
--
-- Run: supabase test db

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(11);

-- ===================================================== what the role is (5)

select is(
  (select count(*)::int from pg_roles
    where rolname = 'backup_reader' and rolcanlogin and rolbypassrls
      and not rolsuper and not rolcreatedb and not rolcreaterole and not rolreplication),
  1,
  'backup_reader can log in and bypass row-level security, and is no superuser and cannot create roles, databases or replication');

select is(
  (select count(*)::int from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = 'backup_reader'),
  0,
  'backup_reader belongs to no other role, so it inherits nothing from anon, authenticated or service_role');

select ok(
  exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
           where r.rolname = 'backup_reader' and 'default_transaction_read_only=on' = any (s.setconfig)),
  'a transaction of backup_reader starts read-only');

select is(
  (select rolconnlimit from pg_roles where rolname = 'backup_reader'),
  2,
  'backup_reader is limited to two connections');

select is(
  (select count(*)::int from pg_roles where rolname = 'backup_reader' and rolvaliduntil is null),
  1,
  'the role has no expiry of its own, so the owner decides when it ends');

-- =============================================== what it can read (4)

create temporary table _tables on commit drop as
  select c.oid, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p')
     and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e');

select isnt_empty($q$ select 1 from _tables $q$, 'there are tables to back up');

select is_empty(
  $q$ select relname from _tables where not has_table_privilege('backup_reader', oid, 'SELECT') $q$,
  'backup_reader can read every table in public, so no table is missing from a backup');

select is_empty(
  $q$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'S'
         -- a CASE, because the planner may evaluate this for an index before it has applied relkind = 'S'
         and case when c.relkind = 'S' then not has_sequence_privilege('backup_reader', c.oid, 'SELECT') end $q$,
  'backup_reader can read every sequence in public, so a restore can set them where they were');

-- Row-level security does not hide a household from it. A household is made here as the test's own role, and
-- the role's own query writes what it saw into a temporary table, because pgTAP's functions live in a schema
-- the role has no business reading.
-- Triggers are off for this one insert: the audit trigger wants a signed-in account, and this test is not about it.
set local session_replication_role = replica;
insert into public.household (id, name, kind) values
  ('cccccccc-9999-4999-8999-000000000001', 'Backup household', 'demo');
set local session_replication_role = origin;

create temporary table _seen (n int) on commit drop;
grant insert, select on _seen to backup_reader;

-- The test's own role may only become a role it belongs to; this is undone with the transaction.
grant backup_reader to current_user;
set local role backup_reader;
insert into _seen select count(*)::int from public.household where id = 'cccccccc-9999-4999-8999-000000000001';
reset role;

select is((select n from _seen), 1,
  'backup_reader sees a household although it belongs to no one and has no membership');

-- ==================================================== what it cannot do (2)

select is_empty(
  $q$ select relname from _tables
       where has_table_privilege('backup_reader', oid, 'INSERT')
          or has_table_privilege('backup_reader', oid, 'UPDATE')
          or has_table_privilege('backup_reader', oid, 'DELETE')
          or has_table_privilege('backup_reader', oid, 'TRUNCATE')
          or has_table_privilege('backup_reader', oid, 'REFERENCES')
          or has_table_privilege('backup_reader', oid, 'TRIGGER') $q$,
  'backup_reader holds no write or schema-shaping privilege on any table');

select ok(
  not has_schema_privilege('backup_reader', 'public', 'CREATE'),
  'backup_reader cannot create anything in public');

select * from finish();

rollback;
