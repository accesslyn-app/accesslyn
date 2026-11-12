#!/usr/bin/env bash
# Start a disposable local cluster. Never connect to a configured application DB.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../../.." && pwd)"
rehearsal="$repo/database/tests/rehearsal"
if [[ -n "${PG_BIN:-}" ]]; then export PATH="$PG_BIN:$PATH"; fi
for command in initdb pg_ctl psql python3; do command -v "$command" >/dev/null; done
unset PGDATABASE PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS PGHOSTADDR
directory="$(mktemp -d /tmp/accesslyn-rehearsal.XXXXXX)"
export PGHOST="$directory" PGPORT=55428 PGUSER=postgres PGDATABASE=postgres
cleanup() {
  pg_ctl -D "$directory/data" -m fast stop >/dev/null 2>&1 || true
  rm -rf -- "$directory"
}
trap cleanup EXIT
args=()
if [[ -n "${PG_SHARE:-}" ]]; then args=(-L "$PG_SHARE"); fi
initdb -D "$directory/data" -U postgres --auth=trust --no-locale -E UTF8 "${args[@]}" >/dev/null
pg_ctl -D "$directory/data" -l "$directory/server.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$directory -c port=$PGPORT" start >/dev/null
psql=(psql -X -qAt -v ON_ERROR_STOP=1)
"${psql[@]}" -f "$rehearsal/bootstrap.sql"
for migration in "$repo"/database/migrations/*.sql; do "${psql[@]}" -f "$migration"; done
for check in day7_facilities day8_facility_details day9_reports day10_moderation day11_publication day14_verification day16_worker_reliability day18_scoring day20_scoring_reviews day21_remediation day22_readiness day23_facility_management day24_facility_quality day26_reconciliation_readiness; do
  "${psql[@]}" -f "$repo/database/tests/$check.sql" >"$directory/$check.log"
  printf '%s passed\n' "$check"
done
{
  sed '/^ROLLBACK;/,$d' "$repo/database/tests/day20_scoring_reviews.sql"
  sed '/^BEGIN;$/d' "$repo/database/tests/day25_facility_reconciliation.sql"
} >"$directory/day25.sql"
"${psql[@]}" -f "$directory/day25.sql" >"$directory/day25.log"
printf 'day25_facility_reconciliation with frozen review evidence passed\n'
"${psql[@]}" -f "$rehearsal/dataset.sql"
python3 "$rehearsal/concurrency.py" prepare
"${psql[@]}" -f "$rehearsal/performance.sql"
python3 "$rehearsal/concurrency.py" race
