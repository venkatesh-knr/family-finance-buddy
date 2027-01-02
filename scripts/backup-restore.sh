#!/usr/bin/env bash
#
# famfinast — restore a dump made by backup-dump.sh into a database that already has the schema
# (docs/runbook-restore.md; roadmap slice 4.5).
#
# Usage: scripts/backup-restore.sh <dump> <superuser-database-url>
#
# The target is a database that has had every migration applied and holds nothing of its own: a local stack
# for the drill, or a new Supabase project in a real recovery. Migrations seed some reference rows, so the
# public tables are emptied first, then the dump is loaded with triggers off (so the audit trigger writes
# nothing about a restore, and foreign keys do not have to be satisfied in load order). Switching triggers off
# needs the owner's role, which is why this takes the owner's URL and not backup_reader's.
#
# It will empty the public tables of whatever database it is pointed at. It refuses a URL that is not local
# unless I_AM_RESTORING_INTO=<host> names that host, so a copy-and-paste cannot empty the live project.

set -euo pipefail

DUMP="${1:?Usage: backup-restore.sh <dump> <superuser-database-url>}"
URL="${2:?Usage: backup-restore.sh <dump> <superuser-database-url>}"

HOST="$(printf '%s' "${URL}" | sed -E 's#^[a-z]+://([^@/]*@)?([^:/?]+).*#\2#')"
case "${HOST}" in
  127.0.0.1|localhost|::1) ;;
  *)
    if [ "${I_AM_RESTORING_INTO:-}" != "${HOST}" ]; then
      echo "Refusing to empty and restore into ${HOST}. If that is a new, empty project you mean to restore into, set I_AM_RESTORING_INTO=${HOST}." >&2
      exit 1
    fi
    ;;
esac

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib/backup-quietly.sh
. "${HERE}/lib/backup-quietly.sh"

# An error is reported by its code alone, never with the row it failed on. RESTORE_VERBOSITY=default shows all of it,
# for a real recovery on your own machine.
VERBOSITY="${RESTORE_VERBOSITY:-sqlstate}"

quietly psql "${URL}" -v ON_ERROR_STOP=1 -v VERBOSITY="${VERBOSITY}" -q <<'SQL'
set session_replication_role = replica;
do $empty$
declare t text;
begin
  for t in
    select format('%I.%I', n.nspname, c.relname)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
       and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
  loop
    execute format('truncate table %s restart identity cascade', t);
  end loop;
end
$empty$;
SQL

# Triggers are switched off for the session with session_replication_role, in the same psql session that loads the
# data: not with pg_restore --disable-triggers (it alters each table's system triggers, which even the project's
# postgres role may not do), and not with PGOPTIONS (the same role may set the parameter in a session but is refused it
# in the connection's start-up). pg_restore writes the data as SQL, and psql runs it inside one transaction.
{
  echo "set session_replication_role = replica;"
  pg_restore --data-only --no-owner --file - "${DUMP}"
} | quietly psql "${URL}" -v ON_ERROR_STOP=1 -v VERBOSITY="${VERBOSITY}" --single-transaction -q
echo "Restored."
