-- famfinast — a read-only role for the nightly backup (docs/roadmap.md slice 4.5, docs/runbook-restore.md).
--
-- The backup job runs pg_dump, and a dump has to read every row of every household. Row-level security is
-- the boundary that stops that for every other role, so this role is the one deliberate exception: it
-- bypasses row-level security, and it can do nothing else. It cannot write, it cannot change the schema,
-- it is a member of no other role, and it has no password until the owner sets one by hand (below). The
-- migration holds no secret.
--
-- Why a role that bypasses the boundary is acceptable, and what it costs. It reads private entries along
-- with everything else, because a backup that left them out would not be a backup. Its connection string is
-- therefore the most sensitive credential the project holds after the secret key, and is handled as one:
-- a workflow secret for the backup and restore-drill jobs only, never used at build time, and the output is
-- encrypted to the owner's public key before it leaves the job. The secret key is not involved at all.
--
-- Setting the password (the owner does this once, in the dashboard's SQL editor, never in a migration):
--   alter role backup_reader with password '<a long random password>';
-- and, to retire the backup, `alter role backup_reader with nologin;`.

do $role$
begin
  if not exists (select 1 from pg_roles where rolname = 'backup_reader') then
    create role backup_reader
      with login noinherit nosuperuser nocreatedb nocreaterole noreplication bypassrls connection limit 2;
  end if;
end
$role$;

comment on role backup_reader is
  'Read-only, bypasses row-level security, used only by the backup and restore-drill jobs. See supabase/migrations/20261211120000_backup_reader.sql.';

-- A second, independent brake: whatever it is asked to do, a transaction of this role starts read-only.
alter role backup_reader set default_transaction_read_only = on;

-- Read, and only read. Every table and sequence in public now, and every one a later migration adds: the
-- default privileges are what stop the backup quietly missing next month's table. The pgTAP file for this
-- migration fails the deploy if any table is not readable by the role.
grant usage on schema public to backup_reader;
grant select on all tables in schema public to backup_reader;
grant select on all sequences in schema public to backup_reader;

alter default privileges in schema public grant select on tables to backup_reader;
alter default privileges in schema public grant select on sequences to backup_reader;
