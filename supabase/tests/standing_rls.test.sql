-- famfinast — schema-wide assertions about access, so that a new table or function that forgets its guard
-- fails the deploy instead of relying on somebody remembering (docs/design/trust-and-security.md,
-- "Hardening the backend"; CLAUDE.md, "Data access and security").
--
-- These are written against the whole schema, not against a list of tables, so a table added next month is
-- held to them without anyone editing this file. Each failure names the offender in its diagnostics.
--
-- Not covered here, on purpose: whether a policy is *correct*. That is what the per-feature tests that
-- prove a policy denies are for. This file only proves every table has been through the door at all.

create extension if not exists pgtap with schema extensions;

set search_path to extensions, public, pg_catalog;

begin;

select plan(11);

-- Every ordinary table in public that is the project's own (not an extension's).
create temporary table _tables on commit drop as
  select c.oid, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p')
     and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e');

-- The tables that hold household data: the ones with a household_id column. Reference data that belongs to
-- nobody in particular (tax rules, prices, exchange rates) has none, and is read-only to a client.
create temporary table _household_tables on commit drop as
  select t.oid, t.relname
    from _tables t
   where exists (
     select 1 from pg_attribute a
      where a.attrelid = t.oid and a.attname = 'household_id' and not a.attisdropped and a.attnum > 0
   );

select isnt_empty($q$ select 1 from _tables $q$, 'the schema has tables to hold to these rules');

-- Known failures against the schema as it stood on 11 December 2026, found by the first run of this file and left
-- for the maintainer: fixing one is a migration, and this file adds none. Each is named here, so that a NEW
-- offender fails the deploy (the plain assertions below leave these out), and each also has a 	odo assertion
-- that is red today and goes green when it is fixed, at which point the name comes off this list.
create temporary table _known_not_forced (relname text primary key) on commit drop;
insert into _known_not_forced values ('audit_log'), ('bond_rating_change'), ('price'), ('scheme_rate'), ('tax_rule');

create temporary table _known_definer_open_to_anon (signature text primary key) on commit drop;
insert into _known_definer_open_to_anon values
  ('app.account_cycle_guard()'), ('app.close_without_card_check()'), ('app.handle_new_auth_user()');

-- 1. Row-level security is on, and forced, on every table. Enabled alone is bypassed by the table's owner;
--    forcing it is what makes "deny by default" true for the owner's own sessions as well.
select is_empty(
  $q$ select t.relname from _tables t join pg_class c on c.oid = t.oid where not c.relrowsecurity order by 1 $q$,
  'every table in public has row-level security enabled'
);

select is_empty(
  $q$ select t.relname from _tables t join pg_class c on c.oid = t.oid
       where not c.relforcerowsecurity and t.relname not in (select relname from _known_not_forced) order by 1 $q$,
  'every table in public has row-level security forced, but the five known (below)'
);

select todo_start('five tables are enabled but not forced: audit_log, bond_rating_change, price, scheme_rate, tax_rule; a migration, for the maintainer');
select is_empty(
  $q$ select t.relname from _tables t join pg_class c on c.oid = t.oid where not c.relforcerowsecurity order by 1 $q$,
  'every table in public has row-level security forced, without exception'
);
select * from todo_end();

-- 2. At least one policy. A table with none returns nothing to a client, which is correct and safe, but it is
--    almost always a table somebody meant to expose and forgot; if one is deliberate it is listed here by name,
--    with the reason, and nowhere else.
select is_empty(
  $q$ select t.relname from _tables t
       where not exists (select 1 from pg_policy p where p.polrelid = t.oid)
       order by 1 $q$,
  'every table in public has at least one policy'
);

-- 3. No client can delete from anything. Deletes are soft everywhere; the two hard deletes the project
--    allows (reset_demo_household, reverse_template_batch) are definer functions, not a grant on a table.
select is_empty(
  $q$ select t.relname || ' → ' || r.rolname
        from _tables t cross join (select rolname from pg_roles where rolname in ('anon', 'authenticated')) r
       where has_table_privilege(r.rolname, t.oid, 'DELETE')
       order by 1 $q$,
  'no table in public grants DELETE to anon or authenticated'
);

-- 4. Every table holding household data has its audit trigger (app.write_audit), in the same migration that
--    created it. The only table exempt is import_batch_row, by the maintainer's decision (docs/decisions.md,
--    Upload): the ledger of an upload keeps images of rows that are private to whoever made it, and an audit
--    row is readable by the household. audit_log is the log itself.
--    credit_entry and income_entry are NOT in this list: they keep their trigger, and what is narrowed is who
--    may read the audit row (LI-I22), which is asserted in ledger_income.test.sql.
create temporary table _audit_exempt (relname text primary key) on commit drop;
insert into _audit_exempt values ('import_batch_row'), ('audit_log');

select is_empty(
  $q$ select t.relname from _household_tables t
       where t.relname not in (select relname from _audit_exempt)
         and not exists (
           select 1 from pg_trigger g
             join pg_proc f on f.oid = g.tgfoid
             join pg_namespace fn on fn.oid = f.pronamespace
            where g.tgrelid = t.oid and not g.tgisinternal
              and fn.nspname = 'app' and f.proname = 'write_audit'
         )
       order by 1 $q$,
  'every table holding household data has an audit trigger, but import_batch_row and the log itself'
);

select is_empty(
  $q$ select t.relname from _household_tables t
       where t.relname in ('credit_entry', 'income_entry')
         and not exists (
           select 1 from pg_trigger g
             join pg_proc f on f.oid = g.tgfoid
             join pg_namespace fn on fn.oid = f.pronamespace
            where g.tgrelid = t.oid and not g.tgisinternal
              and fn.nspname = 'app' and f.proname = 'write_audit'
         ) $q$,
  'credit_entry and income_entry keep their audit triggers; only who reads the audit row is narrowed'
);

-- 5. Every SECURITY DEFINER function in public and app sets its own search_path (otherwise a caller who can
--    create objects can shadow one the function names), and is not executable by anon.
create temporary table _definers on commit drop as
  select p.oid, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as signature, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'app')
     and p.prosecdef
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');

select is_empty(
  $q$ select signature from _definers
       where proconfig is null or not exists (select 1 from unnest(proconfig) c where c like 'search_path=%')
       order by 1 $q$,
  'every SECURITY DEFINER function in public and app sets search_path'
);

select is_empty(
  $q$ select signature from _definers
       where has_function_privilege('anon', oid, 'EXECUTE') and signature not in (select signature from _known_definer_open_to_anon) order by 1 $q$,
  'no SECURITY DEFINER function in public or app is executable by anon, but the three known (below)'
);

select todo_start('three trigger functions keep the default EXECUTE for PUBLIC: app.account_cycle_guard, app.close_without_card_check, app.handle_new_auth_user; a migration, for the maintainer');
select is_empty(
  $q$ select signature from _definers where has_function_privilege('anon', oid, 'EXECUTE') order by 1 $q$,
  'no SECURITY DEFINER function in public or app is executable by anon, without exception'
);
select * from todo_end();

select * from finish();

rollback;
