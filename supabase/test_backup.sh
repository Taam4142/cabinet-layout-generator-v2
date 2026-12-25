#!/bin/bash
# Is really everything in the nightly backup? Takes the script out of .github/workflows/backup.yml and runs it on the
# database that test_schema.sql leaves behind, through a real PostgREST with the limit of Supabase: 1,000 rows in one answer.
# For CI (needs docker, jq, yq), from the root of the repo. There is no Storage here: what would be uploaded is compared
# with the tables.
set -euo pipefail
yml="$PWD/.github/workflows/backup.yml"
cd "$(mktemp -d)"
sql() { psql -h localhost -U postgres -qAt -v ON_ERROR_STOP=1 -c "$1"; }
no() { echo "NOT OK: $1"; exit 1; }

cat > backup.sh <<'EOS'
curl() {
  case "$*" in
    */storage/v1/*) cp dump.json uploaded.json; printf 200 ;;
    *) local a=("${@//\/rest\/v1/}"); command curl "${a[@]/#Authorization/X-Not-Needed}" ;;
  esac
}
EOS
yq '.jobs.backup.steps[0].run' "$yml" >> backup.sh
backup() { SUPABASE_URL=http://localhost:3000 SUPABASE_SERVICE_KEY=x bash -e backup.sh; }

[ "$(sql "select count(*) from public.projects")" = 0 ] || no "run test_schema.sql first"
# the server is not up yet when the backup starts: it has to try again
docker run -d --rm --network host -e PGRST_DB_URI=postgres://postgres@localhost/postgres \
  -e PGRST_DB_ANON_ROLE=service_role -e PGRST_DB_MAX_ROWS=1000 postgrest/postgrest:v16.8 > /dev/null
if backup > empty.txt; then no "a backup without any layout was made"; fi
grep -q "came back EMPTY" empty.txt && [ ! -e uploaded.json ] || no "$(cat empty.txt)"
echo "ok  waits for the server; no layouts at all: stops, and uploads nothing"

sql "insert into public.projects (owner, layout) select (select id from public.profiles where is_admin), '{}' from generate_series(1, 1200);
     insert into public.folders (owner) select (select id from public.profiles where is_admin) from generate_series(1, 1000);
     insert into public.library_items (lib_key, name, width_mm, height_mm, block_ref) select 'part_' || n, 'Part', 1, 1, 'b' from generate_series(1, 1001) n;
     insert into public.allowed_emails (email) select 'a+' || n || '&b=\"c\"@example.com' from generate_series(1, 1100) n;
     insert into public.project_events (action) select 'saved' from generate_series(1, 2500);"
backup | tail -3
for t in projects library_items allowed_emails folders profiles project_events; do
  rows=$(sql "select count(*) from public.$t"); saved=$(jq ".$t | unique | length" uploaded.json)
  [ "$rows" = "$saved" ] || no "$t has $rows rows, the backup $saved"
  echo "ok  $t: all $rows"
done
[ "$(sql "select value->>'projects' from public.system_status where key = 'backup'")" = 1200 ] || no "the time of the backup was not written"
echo "ok  the app is told when the backup was made"
