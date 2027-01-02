#!/usr/bin/env bash
#
# Runs a database command and, if it fails, says why without saying what. PostgreSQL and libpq quote values, rows
# and parts of the connection string in their errors, so only the error lines are printed, with everything quoted
# and anything that looks like a connection string blanked (roadmap slice 4.10: never print a row or a value).

quietly() {
  local errors status=0
  errors="$(mktemp)"
  "$@" 2>"${errors}" || status=$?
  if [ "${status}" -ne 0 ]; then
    echo "::error::$1 failed (exit ${status})." >&2
    grep -E 'ERROR|FATAL|error:' "${errors}" \
      | sed -E 's#postgres(ql)?://[^ ]+#<url>#g; s/"[^"]*("|$)/"..."/g' \
      | head -n 5 >&2 || true
  fi
  rm -f "${errors}"
  return "${status}"
}
