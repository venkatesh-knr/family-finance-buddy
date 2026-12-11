#!/usr/bin/env bash
#
# famfinast — one rehearsal of a restore (docs/runbook-restore.md; roadmap slice 4.5).
#
# Usage: scripts/backup-drill.sh <source-url> <target-superuser-url> [work-dir]
#
# Counts the source, dumps it, counts it again, empties and restores the target, counts the target, and fails
# naming every table that did not come back as it was. The source is read as backup_reader; the target is a
# local stack that has had every migration applied. The source and target may be the same database (the
# check the deploy workflow's neighbour runs on a seeded local stack), because the dump is taken first.

set -euo pipefail

SOURCE="${1:?Usage: backup-drill.sh <source-url> <target-superuser-url> [work-dir]}"
TARGET="${2:?Usage: backup-drill.sh <source-url> <target-superuser-url> [work-dir]}"
WORK="${3:-$(mktemp -d)}"
HERE="$(cd "$(dirname "$0")" && pwd)"

bash "${HERE}/backup-counts.sh" "${SOURCE}" > "${WORK}/before.txt"
bash "${HERE}/backup-dump.sh" "${SOURCE}" "${WORK}/drill.dump"
bash "${HERE}/backup-counts.sh" "${SOURCE}" > "${WORK}/after.txt"

bash "${HERE}/backup-restore.sh" "${WORK}/drill.dump" "${TARGET}"
bash "${HERE}/backup-counts.sh" "${TARGET}" > "${WORK}/restored.txt"

node "${HERE}/backup-compare-counts.mjs" "${WORK}/before.txt" "${WORK}/after.txt" "${WORK}/restored.txt"
