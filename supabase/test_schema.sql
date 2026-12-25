-- Runs schema.sql on an EMPTY Postgres and tries every access rule. CI does it on every push. By hand:
--   docker run --rm -d -p 5433:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
--   psql -h localhost -p 5433 -U postgres -f supabase/test_schema.sql
-- With `-v older=1` like an older Supabase project, which gives every right on a new table to everybody: there the rules
-- of schema.sql alone must hold. A newer project gives none, so schema.sql must give what the app needs.
-- Not for the real project: it makes people and layouts. There it stops at the first line, because the role exists.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;

-- ── what Supabase brings along ──
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
\if :{?older}
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
\endif

-- ── helpers ──
create schema t;
grant usage on schema t to anon, authenticated, service_role;
create function t.ok(fine boolean, what text) returns text language plpgsql as $$
begin
  if fine is not true then raise exception 'NOT OK: %', what; end if;
  return 'ok  ' || what;
end $$;
-- how many rows did it change? 0 also when the database refuses it
create function t.changed(q text) returns bigint language plpgsql as $$
declare n bigint; begin execute q; get diagnostics n = row_count; return n;
exception when insufficient_privilege then return 0; end $$;
-- all rows of all tables that can be seen; a new table without rules shows up here
create function t.visible() returns bigint language plpgsql as $$
declare tab regclass; n bigint; s bigint := 0;
begin
  for tab in select oid from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'p') loop
    begin
      execute format('select count(*) from %s', tab) into n; s := s + n;
    exception when insufficient_privilege then null; -- not even the table: fine
    end;
  end loop;
  return s;
end $$;
create function t.sign_in(mail text) returns uuid language sql as
  $$ insert into auth.users (email) values (mail) returning id $$;
-- the next questions come from this person; null: from a visitor. `reset role` = the SQL editor again
create function t.be(who uuid) returns text language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(who::text, ''), false)
      || set_config('role', case when who is null then 'anon' else 'authenticated' end, false) $$;

-- ═══ a new project ═══
\o /dev/null
\ir schema.sql
\o

insert into public.allowed_emails (email) values ('Anna@example.com'), ('boss@example.com');
select t.sign_in('anna@example.com') as anna \gset
select t.sign_in('boss@example.com') as boss \gset
select t.sign_in('early@example.com') as early \gset
select t.sign_in('stranger@example.com') as stranger \gset
update public.profiles set is_admin = true, display_name = 'Boss' where id = :'boss';
insert into public.system_status (key) values ('backup');
select t.ok((select array_agg(email order by email) from public.profiles) = array['anna@example.com', 'boss@example.com'],
  'signing in gives access only to who is on the list');
insert into public.allowed_emails (email) values ('Early@Example.com');
select t.ok(exists (select 1 from public.profiles where id = :'early'), 'signed in first, on the list later: gets access');
select t.sign_in('typo@example.com') as typo \gset
insert into public.allowed_emails (email) values ('tpyo@example.com');
update public.allowed_emails set email = 'typo@example.com' where email = 'tpyo@example.com';
select t.ok(exists (select 1 from public.profiles where id = :'typo'), 'an email on the list is corrected: gets access');

-- ═══ a colleague ═══
select t.be(:'anna') as x \gset
select t.ok(public.is_member() and not public.is_admin(), 'a colleague is a member and no admin');
insert into public.projects (owner, name, layout) values (:'anna', 'RTU-07', '{"elements":[{"lib_key":"up_1"}]}') returning id as rtu \gset
insert into public.folders (owner, name) values (:'anna', 'Job');
insert into public.library_items (lib_key, name, width_mm, height_mm, block_ref, created_by)
  values ('up_1', 'PLC', 70, 103, 'b1', :'anna'), ('up_2', 'Relay', 6, 90, 'b2', :'anna');
insert into public.project_events (project_id, actor, action) values (:'rtu', :'anna', 'saved');
insert into public.project_revisions (project_id, layout, saved_by, saved_at)
  select :'rtu', '{}', :'anna', now() - n * interval '1 minute' from generate_series(1, 25) n;
select t.ok((select count(*) from public.project_revisions) = 20, 'the history keeps the last 20 saves');
select t.ok(t.changed(format('insert into public.projects (owner, layout) values (%L, ''{}'')', :'boss')) = 0
  and t.changed(format('insert into public.folders (owner) values (%L)', :'boss')) = 0
  and t.changed(format('insert into public.project_events (actor, action) values (%L, ''deleted'')', :'boss')) = 0
  and t.changed(format('insert into public.project_revisions (project_id, layout, saved_by) values (%L, ''{}'', %L)', :'rtu', :'boss')) = 0,
  'nothing can be added in the name of somebody else');
select t.ok(t.changed('update public.library_items set name = ''x''') = 0 and t.changed('delete from public.library_items') = 0,
  'shared parts: a colleague adds them, only an admin changes them');
select t.ok(t.changed('update public.project_revisions set name = ''x''') = 0 and t.changed('delete from public.project_revisions') = 0
  and t.changed('update public.project_events set action = ''x''') = 0 and t.changed('delete from public.project_events') = 0,
  'nobody changes the history or the log');
select t.ok((select count(*) from public.system_status) = 1 and t.changed('insert into public.system_status (key) values (''x'')') = 0
  and t.changed('update public.system_status set value = ''{}''') = 0, 'the time of the last backup: read only');
select t.ok((select count(*) from public.allowed_emails) = 0
  and t.changed('insert into public.allowed_emails (email) values (''friend@example.com'')') = 0, 'the list of emails: neither see nor change');
select t.ok(t.changed(format('update public.profiles set display_name = ''Anna K.'' where id = %L', :'anna')) = 1
  and t.changed(format('update public.profiles set display_name = ''x'' where id = %L', :'boss')) = 0, 'the own display name, not that of others');
select t.ok(t.changed('update public.profiles set is_admin = true') = 0 and t.changed('update public.profiles set email = ''x''') = 0,
  '… and nothing else in the own profile');
select t.be(:'early') as x \gset
select t.ok(t.changed('update public.projects set rev = ''B''') = 1 and t.changed('update public.folders set name = ''Job 7''') = 1
  and t.changed('delete from public.projects') = 0 and t.changed('delete from public.folders') = 0,
  'layouts and folders of others: change yes, delete no');

-- ═══ people from outside ═══
select t.be(:'stranger') as x \gset
select t.ok(t.visible() = 0, 'signed in but not on the list: sees nothing');
select t.ok(t.changed(format('insert into public.projects (owner, layout) values (%L, ''{}'')', :'stranger')) = 0
  and t.changed('update public.projects set rev = ''X''') = 0 and t.changed('delete from public.projects') = 0, '… and changes nothing');
reset role;
update public.projects set share_token = 'token-1' where id = :'rtu';
select t.be(null) as x \gset
select t.ok(t.visible() = 0 and t.changed('update public.projects set rev = ''X''') = 0 and t.changed('delete from public.projects') = 0
  and t.changed('insert into public.allowed_emails (email) values (''me@example.com'')') = 0, 'a visitor sees nothing and changes nothing');
select t.ok((select count(*) from public.shared_project('token-2')) = 0 and (select count(*) from public.shared_project(null)) = 0,
  'a wrong share link shows nothing');
select t.ok((select name = 'RTU-07' and catalog ? 'up_1' and not catalog ? 'up_2' from public.shared_project('token-1')),
  'the right one shows that layout with its own parts');

-- ═══ taken off the list ═══
reset role;
delete from public.allowed_emails where lower(email) in ('anna@example.com', 'boss@example.com');
select t.be(:'anna') as x \gset
select t.ok(not public.is_member() and t.visible() = 0, 'taken off the list: sees nothing any more');
select t.ok(t.changed(format('insert into public.projects (owner, layout) values (%L, ''{}'')', :'anna')) = 0
  and t.changed('update public.projects set rev = ''X''') = 0 and t.changed('delete from public.projects') = 0
  and t.changed('delete from public.folders') = 0 and t.changed('update public.profiles set display_name = ''X''') = 0,
  '… and changes nothing, not even the own layouts');
select t.be(:'boss') as x \gset
select t.ok(not public.is_admin() and t.visible() = 0
  and t.changed('insert into public.allowed_emails (email) values (''boss@example.com'')') = 0, 'an admin too, and can''t come back alone');
reset role;
insert into public.allowed_emails (email) values ('anna@example.com'), ('Boss@example.com');
select t.be(:'anna') as x \gset
select t.ok((select count(*) from public.projects where owner = :'anna') = 1
  and (select display_name from public.profiles where id = :'anna') = 'Anna K.', 'back on the list: everything is as it was');

-- ═══ an admin ═══
select t.be(:'boss') as x \gset
select t.ok(t.changed('update public.library_items set name = ''Relay 24V'' where lib_key = ''up_2''') = 1
  and t.changed('delete from public.library_items where lib_key = ''up_2''') = 1, 'an admin changes and deletes shared parts');
insert into public.allowed_emails (email) values ('stranger@example.com');
select t.ok(exists (select 1 from public.profiles where id = :'stranger'), 'an admin puts somebody on the list: gets access');
select t.changed('delete from public.projects') as n \gset
select t.ok(:n = 1 and (select count(*) from public.project_revisions) = 0
  and (select project_id is null and project_name is not null from public.project_events), 'an admin deletes any layout; the log keeps it');

-- ═══ the backup job ═══
reset role;
set role service_role;
select t.ok(t.visible() >= 11 and t.changed('update public.system_status set updated_at = now()') = 1, 'the backup job reads all and writes its time');
reset role;

-- ═══ the file runs again, as after each change of it ═══
delete from public.profiles where id = :'early'; -- locked out, as before the trigger existed
-- … and before the list was asked every time: whoever had a profile was in
create or replace function public.is_member() returns boolean language sql security definer stable set search_path = public as
  $$ select exists (select 1 from public.profiles p where p.id = auth.uid()) $$;
delete from public.allowed_emails where lower(email) in ('anna@example.com', 'boss@example.com');
insert into public.allowed_emails (email) values ('new@example.com');
\o who.txt
\ir schema.sql
\o
select t.ok(exists (select 1 from public.profiles where id = :'early'), 'running it again lets in who was locked out');
select t.ok((select is_admin and display_name = 'Boss' from public.profiles where id = :'boss'), '… and leaves the others as they are');
\set who `cat who.txt; rm who.txt`
select t.ok(:'who' = E'boss@example.com|yes|admin\nearly@example.com|yes|\nnew@example.com|yes, has not signed in yet|\n'
  'stranger@example.com|yes|\ntypo@example.com|yes|\nanna@example.com|NO, not on the list|',
  'its answer says who can get in: an admin is put on the list, whoever else was taken off it is out');
delete from public.allowed_emails where email = 'boss@example.com';
\o /dev/null
\ir schema.sql
\o
select t.ok(not exists (select 1 from public.allowed_emails where email = 'boss@example.com'), 'once: an admin who is taken off later stays out');
select t.ok((select bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'),
  'every table has its rules switched on');
\echo all rules hold
