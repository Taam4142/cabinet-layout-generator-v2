#!/bin/bash
# The way of a real project: an older schema.sql with a layout in it, and then the new file over it. From every version there was.
# For CI, after test_schema.sql (it makes the roles), from the root of the repo with its whole history.
set -euo pipefail
export PGHOST=localhost PGUSER=postgres PGOPTIONS="-c client_min_messages=warning"
n=0
for v in $(git log --format=%h -- supabase/schema.sql); do
  createdb "from_$v"; export PGDATABASE="from_$v"
  psql -qv ON_ERROR_STOP=1 -c "create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as 'select null::uuid'; grant usage on schema auth to anon, authenticated, service_role;"
  git show "$v:supabase/schema.sql" | psql -qv ON_ERROR_STOP=1 > /dev/null
  psql -qv ON_ERROR_STOP=1 -c "insert into public.allowed_emails (email) values ('you@example.com'); insert into auth.users (email) values ('you@example.com');
    insert into public.projects (owner, name, layout) select id, 'Old', '{\"elements\": [{\"id\": \"e1\"}]}' from public.profiles;"
  psql -qv ON_ERROR_STOP=1 -f supabase/schema.sql > /dev/null
  got=$(psql -qAtv ON_ERROR_STOP=1 -c "update public.projects set share_token = 'token'; set role anon;
    select layout::text || ' ' || (cabinet_pictures is null) from public.shared_project('token'); reset role;
    select count(*) || share_view from public.projects group by share_view; select count(*) from public.cabinets;" | tr '\n' ' ')
  [ "$got" = '{"elements": [{"id": "e1"}]} true 1panel 0 ' ] || { echo "NOT OK: from version $v: $got"; exit 1; }
  n=$((n + 1))
done
[ "$n" -gt 1 ] || { echo "NOT OK: the history of schema.sql is missing"; exit 1; }
echo "ok  from each of the $n versions of schema.sql: the layout is as before, and a link shows it"
