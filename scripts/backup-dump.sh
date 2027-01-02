#!/usr/bin/env bash
#
# famfinast — dump the household data (docs/runbook-restore.md; roadmap slice 4.5).
#
# Usage: scripts/backup-dump.sh <database-url> <out.dump>
#
# pg_dump as the read-only backup_reader role (supabase/migrations/20261211120000_backup_reader.sql), in the
# custom format, data only: the schema is rebuilt from supabase/migrations/, which is in git, so what a backup
# has to carry is the rows. Only `public` is dumped: that is where every household table lives, and it is the
# one schema the role is granted.
#
# The output is plaintext. The caller encrypts it before it leaves the machine; this script never writes
# anywhere but the path it is given and never prints the connection string.

set -euo pipefail

URL="${1:?Usage: backup-dump.sh <database-url> <out.dump>}"
OUT="${2:?Usage: backup-dump.sh <database-url> <out.dump>}"

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib/backup-quietly.sh
. "${HERE}/lib/backup-quietly.sh"

quietly pg_dump "${URL}" \
  --format=custom --data-only --schema=public \
  --no-owner --no-privileges --no-comments \
  --file "${OUT}"

# A dump that lists no table data is not a backup, whatever its size.
ENTRIES="$(pg_restore --list "${OUT}" | grep -c ' TABLE DATA ' || true)"
if [ "${ENTRIES}" -lt 1 ]; then
  echo "::error::The dump lists no table data." >&2
  exit 1
fi
echo "Dumped ${ENTRIES} tables, $(wc -c < "${OUT}") bytes."
