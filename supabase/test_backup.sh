#!/bin/bash
# Is really everything in the nightly backup? Takes the script out of .github/workflows/backup.yml and runs it on the
# database that test_schema.sql leaves behind, through a real PostgREST with the limit of Supabase: 1,000 rows in one answer.
# For CI (needs docker, jq, yq), from the root of the repo. There is no Storage here: a folder stands in for it.
set -euo pipefail
yml="$PWD/.github/workflows/backup.yml"
cd "$(mktemp -d)"
sql() { psql -h localhost -U postgres -qAt -v ON_ERROR_STOP=1 -c "$1"; }
no() { echo "NOT OK: $1"; exit 1; }

cat > backup.sh <<'EOS'
# Storage, as far as the backup uses it: a list has at most two names, a file that is there stays, NO_STORAGE says no
curl() {
  local a=("$@") i out data offset
  for ((i = 0; i < $#; i++)); do case "${a[i]}" in -o) out="${a[i + 1]}" ;; --data | --data-binary) data="${a[i + 1]}" ;; esac; done
  case "$*" in
    */storage/v1/object/list/backups)
      offset=$(jq .offset <<< "$data")
      mkdir -p backups/cabinets
      find backups/cabinets -type f -printf '%f\n' | sort | jq -R '{name: .}' | jq -s ".[$offset:$offset + 2]" > "$out"
      printf 200 ;;
    */storage/v1/object/*)
      i="${a[-1]#*/storage/v1/object/}"
      if [[ "$i" = *cabinets* && -n "${NO_STORAGE:-}" ]]; then echo full > "$out"; printf 413; return; fi
      if [[ -e "$i" && "$*" != *x-upsert* ]]; then echo Duplicate > "$out"; printf 400; return; fi
      mkdir -p "$(dirname "$i")"; cp "${data#@}" "$i"; printf 200 ;;
    *) a=("${@//\/rest\/v1/}"); command curl "${a[@]/#Authorization/X-Not-Needed}" ;;
  esac
}
EOS
yq '.jobs.backup.steps[0].run' "$yml" >> backup.sh
backup() { SUPABASE_URL=http://localhost:3000 SUPABASE_SERVICE_KEY=x bash -e backup.sh; }
dump() { jq -r "$1" backups/backup-*.json; }

[ "$(sql "select count(*) from public.projects")" = 0 ] || no "run test_schema.sql first"
# the server is not up yet when the backup starts: it has to try again
docker run -d --rm --network host -e PGRST_DB_URI=postgres://postgres@localhost/postgres \
  -e PGRST_DB_ANON_ROLE=service_role -e PGRST_DB_MAX_ROWS=1000 postgrest/postgrest:v16.8 > /dev/null
if backup > empty.txt; then no "a backup without any layout was made"; fi
grep -q "came back EMPTY" empty.txt && [ ! -e backups ] || no "$(cat empty.txt)"
echo "ok  waits for the server; no layouts at all: stops, and uploads nothing"

# between a merge and the next run of schema.sql the new tables are not there
tables() { # their names now, the new ones, and what the server says then
  sql "alter table public.$1 rename to $3; alter table public.$2 rename to $4; notify pgrst, 'reload schema'"
  for _ in $(seq 50); do [ "$(curl -s -o /dev/null -w '%{http_code}' localhost:3000/cabinets)" = "$5" ] && return; sleep 0.2; done
  no "PostgREST didn't notice the tables"
}
sql "insert into public.projects (owner, layout) select id, '{}' from public.profiles where is_admin limit 1"
tables cabinets cabinet_lines c_away l_away 404
backup > old.txt || no "a project with an older schema.sql has no backup: $(cat old.txt)"
[ "$(grep -c "::warning::There is no table cabinet" old.txt)" = 2 ] && [ "$(dump '.projects | length')" = 1 ] || no "$(cat old.txt)"
tables c_away l_away cabinets cabinet_lines 200
echo "ok  schema.sql is older than the cabinets: the rest is saved, with a warning"

sql "insert into public.projects (owner, layout) select (select id from public.profiles where is_admin), '{}' from generate_series(1, 1199);
     insert into public.folders (owner) select (select id from public.profiles where is_admin) from generate_series(1, 1000);
     insert into public.library_items (lib_key, name, width_mm, height_mm, block_ref) select 'part_' || n, 'Part', 1, 1, 'b' from generate_series(1, 1001) n;
     insert into public.allowed_emails (email) select 'a+' || n || '&b=\"c\"@example.com' from generate_series(1, 1100) n;
     insert into public.project_events (action) select 'saved' from generate_series(1, 2500);
     insert into public.cabinet_lines (brand, series, lines) select 'ACME', n, '{}' from generate_series(1, 1001) n;
     insert into public.cabinets (brand, series, model, type, width_mm, height_mm, depth_mm, geometry, pictures)
       select 'ACME', 'EX', n, 'wall', 1, 1, 1, '{}', jsonb_build_object('front', 'M0 0H' || n) from generate_series(1, 5) n;"
backup | tail -8
for t in projects library_items allowed_emails folders profiles project_events cabinet_lines cabinets; do
  rows=$(sql "select count(*) from public.$t"); saved=$(dump ".$t | unique | length")
  [ "$rows" = "$saved" ] || no "$t has $rows rows, the backup $saved"
  echo "ok  $t: all $rows"
done
[ "$(sql "select value->>'projects' from public.system_status where key = 'backup'")" = 1200 ] || no "the time of the backup was not written"
echo "ok  the app is told when the backup was made"

columns=$(sql "select string_agg(column_name, ',' order by column_name collate \"C\") from information_schema.columns
  where table_schema = 'public' and table_name = 'cabinets' and column_name <> 'pictures'")
[ "$(dump '.cabinets[0] | keys | join(",")')" = "$columns" ] || no "cabinets: the backup must have $columns"
pictures() { # every cabinet has its own file with its own pictures
  [ "$(cat backups/cabinets/*.json | jq -r '.id + " " + .pictures.front' | sort)" = "$(sql "select id || ' ' || (pictures->>'front') from public.cabinets" | LC_ALL=C sort)" ]
}
export LC_ALL=C
pictures || no "the pictures of a cabinet are not saved, or not the right ones"
echo "ok  cabinets: every column, the pictures in a file each"

# another night: what is saved is not sent again, a new one is
touch -d 2000-01-01 backups/cabinets/*.json
sql "insert into public.cabinets (brand, series, model, type, width_mm, height_mm, depth_mm, geometry, pictures)
     values ('ACME', 'EX', 'new', 'floor', 1, 1, 1, '{}', '{\"front\": \"M7 7\"}'); update public.system_status set value = '{}'"
if NO_STORAGE=1 backup > full.txt; then no "the pictures were not saved, and the run is green"; fi
grep -q "UPLOAD cabinet .* failed: HTTP 413" full.txt && [ "$(sql "select value from public.system_status where key = 'backup'")" = "{}" ] || no "$(cat full.txt)"
echo "ok  pictures that can't be saved: the run is red, and the app is not told that all is well"
backup > again.txt
[ "$(grep -c "Saved the pictures" again.txt)" = 1 ] && [ "$(find backups/cabinets -newermt 2001-01-01 | grep -c json)" = 1 ] && pictures || no "$(cat again.txt)"
echo "ok  the next night only the new cabinet is sent"
