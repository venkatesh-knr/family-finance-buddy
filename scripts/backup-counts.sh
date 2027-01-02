#!/usr/bin/env bash
#
# famfinast — how many rows each table in public holds, one `table<TAB>count` line a table, sorted.
# Usage: scripts/backup-counts.sh <database-url>
#
# Counted with a real count(*) per table, not the planner's estimate, because the estimate is what a restore
# drill must not be allowed to agree with.

set -euo pipefail

URL="${1:?Usage: backup-counts.sh <database-url>}"

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib/backup-quietly.sh
. "${HERE}/lib/backup-quietly.sh"

quietly psql "${URL}" -v ON_ERROR_STOP=1 -At -F $'\t' -c "
  select c.relname,
         (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
   order by c.relname"
