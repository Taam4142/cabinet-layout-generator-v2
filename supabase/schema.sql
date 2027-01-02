-- Cabinet Layout Generator — Phase 2 schema (Slice 1: auth allowlist + cloud-saved projects)
-- Apply once in the Supabase SQL editor (or `supabase db` CLI). See supabase/README.md.
--
-- Security model: RLS gates ALL data on "this email is in `allowed_emails` now" (is_member) — so a
-- non-allow-listed user can sign in but reads nothing, and who is taken off the list is out at once.
-- This is enforced at the database, not just the UI. test_schema.sql tries every rule (in CI).

-- ───────────────────────────── tables ─────────────────────────────

-- The allowlist (admin-managed). Seed the first emails via the SQL editor (service role
-- bypasses RLS); after that, admins manage it through the policy below.
create table if not exists public.allowed_emails (
  email      text primary key,
  added_by   uuid references auth.users (id),
  created_at timestamptz not null default now()
);

-- One row per allow-listed signed-in user.
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  display_name text,
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- One layout per row, stored as a single JSON blob (anti-lock-in: layouts stay portable JSON).
create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null references public.profiles (id),
  name       text not null default 'Untitled',
  panel_tag  text not null default '',
  rev        text not null default 'A',
  layout     jsonb not null,
  -- the project's non-seed library items (custom + uploaded parts) so a reload
  -- resolves every lib_key. (Shared library + DXF blocks in Storage come in Slice 2.)
  library    jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists projects_updated_at_idx on public.projects (updated_at desc);

-- ──────────────────────── helper functions ────────────────────────
-- SECURITY DEFINER so they read `profiles` WITHOUT triggering its RLS (avoids policy recursion).

-- Once, in a project where is_member doesn't ask the list yet: an admin who isn't on it comes onto it, or the project could
-- lose its only admin. Everybody else who isn't on it is out from now on.
do $$ begin
  if exists (select 1 from pg_proc where oid = to_regprocedure('public.is_member()') and prosrc not like '%allowed_emails%') then
    insert into public.allowed_emails (email)
    select u.email from public.profiles p join auth.users u on u.id = p.id
    where p.is_admin and u.email is not null
      and not exists (select 1 from public.allowed_emails a where lower(a.email) = lower(u.email));
  end if;
end $$;

-- On the list now, not only at the first sign-in. The profile stays when an email is taken off (layouts and the log point to
-- it), and is there again when it comes back.
create or replace function public.is_member()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles p join auth.users u on u.id = p.id
    join public.allowed_emails a on lower(a.email) = lower(u.email) where p.id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean language sql security definer stable set search_path = public as $$
  select public.is_member() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin);
$$;

-- On signup, create a profile ONLY if the email is allow-listed.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.allowed_emails a where lower(a.email) = lower(new.email)) then
    insert into public.profiles (id, email)
    values (new.id, new.email)
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The same when the email comes onto the list AFTER its owner has signed in. Without it, a colleague who tried the app
-- too early stayed locked out for good.
create or replace function public.handle_allowed_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email)
  select u.id, u.email from auth.users u where lower(u.email) = lower(new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_email_allowed on public.allowed_emails;
create trigger on_email_allowed
  after insert or update of email on public.allowed_emails
  for each row execute function public.handle_allowed_email();

-- … and now, for everybody this has happened to already
insert into public.profiles (id, email)
select u.id, u.email from auth.users u join public.allowed_emails a on lower(a.email) = lower(u.email)
on conflict (id) do nothing;

-- ───────────────────────────── RLS ─────────────────────────────
alter table public.allowed_emails enable row level security;
alter table public.profiles       enable row level security;
alter table public.projects       enable row level security;

-- allowed_emails: admins only (seed the first rows via the SQL editor / service role).
drop policy if exists "admins manage allowlist" on public.allowed_emails;
create policy "admins manage allowlist" on public.allowed_emails
  for all using (public.is_admin()) with check (public.is_admin());

-- profiles: any member can read (to show "owned by [name]"); of your own you can change the display name, nothing else.
drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles
  for select using (public.is_member());
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (public.is_member() and id = auth.uid()) with check (public.is_member() and id = auth.uid());
revoke update on public.profiles from anon, authenticated; -- the policy is about rows, not about what is in them
grant update (display_name) on public.profiles to authenticated;

-- projects: shared read among members; insert/update by members; delete by owner or admin.
drop policy if exists "members read projects" on public.projects;
create policy "members read projects" on public.projects
  for select using (public.is_member());
drop policy if exists "members insert projects" on public.projects;
create policy "members insert projects" on public.projects
  for insert with check (public.is_member() and owner = auth.uid());
drop policy if exists "members update projects" on public.projects;
create policy "members update projects" on public.projects
  for update using (public.is_member()) with check (public.is_member());
drop policy if exists "owner or admin delete" on public.projects;
create policy "owner or admin delete" on public.projects
  for delete using (public.is_member() and (owner = auth.uid() or public.is_admin()));

-- ───────────────────────── Slice 2: shared equipment library ─────────────────────────
-- Uploaded-DXF parts shared across all projects. The raw block lives in Supabase Storage
-- (bucket `equipment`, object `<block_ref>.dxf`); this table is the catalog. Add-by-anyone,
-- edit/delete admin-only.
create table if not exists public.library_items (
  lib_key        text primary key,             -- e.g. up_xxxx
  name           text not null,
  source         text not null default 'dxf',
  width_mm       double precision not null,
  height_mm      double precision not null,
  block_ref      text not null,                -- Storage object id (<block_ref>.dxf)
  svg_ref        text,                         -- inline SVG for the editor view
  rail_offset_mm double precision,
  band           int,                          -- category (1..8); also the future BOM type
  manufacturer   text,                         -- BOM: orderable identity (human-entered)
  model          text,                         -- BOM: manufacturer model / part number
  description    text,                         -- BOM: long spec line (falls back to name)
  depth_mm       double precision,             -- how far it stands out from the plate; null = not known
  off_rail       boolean,                      -- true = it doesn't sit on a DIN rail; null = its category says it
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
-- for projects created before these columns existed (idempotent):
alter table public.library_items add column if not exists band int;
alter table public.library_items add column if not exists manufacturer text;
alter table public.library_items add column if not exists model text;
alter table public.library_items add column if not exists description text;
alter table public.library_items add column if not exists depth_mm double precision;
alter table public.library_items add column if not exists off_rail boolean;

alter table public.library_items enable row level security;

-- members read the whole shared library; any member may add; only admins edit/delete.
drop policy if exists "members read library" on public.library_items;
create policy "members read library" on public.library_items
  for select using (public.is_member());
drop policy if exists "members add library" on public.library_items;
create policy "members add library" on public.library_items
  for insert with check (public.is_member() and created_by = auth.uid());
drop policy if exists "admins edit library" on public.library_items;
create policy "admins edit library" on public.library_items
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete library" on public.library_items;
create policy "admins delete library" on public.library_items
  for delete using (public.is_admin());

-- ── project_revisions: the last ~20 saves of every project (RISK_REVIEW R1) ──
-- Every save also writes a revision here, so one bad save no longer destroys a
-- drawing — any recent version can be restored from the History dialog. Rows are
-- trimmed automatically (trigger below); deleting a project deletes its history.
create table if not exists public.project_revisions (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name       text not null default 'Untitled',   -- project name at save time
  layout     jsonb not null,
  library    jsonb not null default '{}'::jsonb, -- the project-local parts snapshot
  saved_by   uuid references public.profiles (id),
  saved_at   timestamptz not null default now()
);
create index if not exists project_revisions_proj_idx
  on public.project_revisions (project_id, saved_at desc);

-- keep only the newest 20 revisions per project (SECURITY DEFINER so the trim
-- isn't blocked by RLS; members have no direct delete right)
create or replace function public.trim_project_revisions()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.project_revisions
  where project_id = new.project_id
    and id not in (
      select id from public.project_revisions
      where project_id = new.project_id
      order by saved_at desc
      limit 20
    );
  return new;
end $$;
drop trigger if exists trim_revisions on public.project_revisions;
create trigger trim_revisions after insert on public.project_revisions
  for each row execute function public.trim_project_revisions();

alter table public.project_revisions enable row level security;
drop policy if exists "members read revisions" on public.project_revisions;
create policy "members read revisions" on public.project_revisions
  for select using (public.is_member());
drop policy if exists "members add revisions" on public.project_revisions;
create policy "members add revisions" on public.project_revisions
  for insert with check (public.is_member() and saved_by = auth.uid());
-- no update/delete policies: history is append-only (the trigger trims).

-- ── folders: team-shared, one-level grouping of layouts (Job → its cabinets) ──
create table if not exists public.folders (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default 'Folder',
  owner      uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- a layout's folder (null = Unfiled). Deleting a folder UN-FILES its layouts, never deletes them.
alter table public.projects add column if not exists folder_id uuid references public.folders (id) on delete set null;
create index if not exists projects_folder_idx on public.projects (folder_id);

alter table public.folders enable row level security;
-- shared like projects: any member reads/creates/renames; delete by owner or admin.
drop policy if exists "members read folders" on public.folders;
create policy "members read folders" on public.folders for select using (public.is_member());
drop policy if exists "members insert folders" on public.folders;
create policy "members insert folders" on public.folders
  for insert with check (public.is_member() and owner = auth.uid());
drop policy if exists "members update folders" on public.folders;
create policy "members update folders" on public.folders
  for update using (public.is_member()) with check (public.is_member());
drop policy if exists "owner or admin delete folders" on public.folders;
create policy "owner or admin delete folders" on public.folders
  for delete using (public.is_member() and (owner = auth.uid() or public.is_admin()));

-- ── cabinets: the list of cabinets a panel can be built into ──────────────────
-- A row NEVER changes and is never deleted: layouts keep its numbers and find its pictures here by the id. An admin who
-- edits a cabinet adds a new row that `replaces` the old one, and deleting only hides it. So old layouts stay as they are.
create table if not exists public.cabinets (
  id         uuid primary key default gen_random_uuid(),
  brand      text not null,
  series     text not null,
  model      text not null,
  type       text not null check (type in ('floor', 'wall', 'pole')),
  width_mm   double precision not null,          -- the size it is sold with, rounded
  height_mm  double precision not null,
  depth_mm   double precision not null,
  geometry   jsonb not null,                     -- real sizes, views, panel, nuts (web/src/model/types.ts)
  pictures   jsonb not null,                     -- the lines of each view; can be over 1 MB, so a list doesn't ask for it
  replaces   uuid references public.cabinets (id),
  hidden_at  timestamptz,                        -- not in the list: deleted, replaced, or it came with a file
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create or replace function public.hide_replaced_cabinet()
returns trigger language plpgsql set search_path = public as $$
begin
  update public.cabinets set hidden_at = now() where id = new.replaces;
  return new;
end $$;
drop trigger if exists hide_replaced on public.cabinets;
create trigger hide_replaced after insert on public.cabinets
  for each row when (new.replaces is not null) execute function public.hide_replaced_cabinet();

alter table public.cabinets enable row level security;
-- only admins put one into the list, edit (replace) and delete (hide) it. A member may add a hidden one: a layout out of a
-- file can bring a cabinet that this database doesn't have.
drop policy if exists "members read cabinets" on public.cabinets;
create policy "members read cabinets" on public.cabinets
  for select using (public.is_member());
drop policy if exists "members add cabinets" on public.cabinets;
create policy "members add cabinets" on public.cabinets
  for insert with check (public.is_member() and created_by = auth.uid() and (public.is_admin() or (replaces is null and hidden_at is not null)));
drop policy if exists "admins hide cabinets" on public.cabinets;
create policy "admins hide cabinets" on public.cabinets
  for update using (public.is_admin()) with check (public.is_admin());
revoke update, delete on public.cabinets from anon, authenticated;
grant update (hidden_at) on public.cabinets to authenticated; -- the policy is about rows, not about what is in them

-- The text lines a team prints on the cabinet page, saved per series. Saving again replaces them; no layout changes by it.
create table if not exists public.cabinet_lines (
  id         uuid primary key default gen_random_uuid(),
  brand      text not null,
  series     text not null,
  lines      text[] not null check (cardinality(lines) <= 10), -- box 1 to 10, empty ones too
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  unique (brand, series)
);
alter table public.cabinet_lines enable row level security;
drop policy if exists "members read cabinet lines" on public.cabinet_lines;
create policy "members read cabinet lines" on public.cabinet_lines
  for select using (public.is_member());
drop policy if exists "members add cabinet lines" on public.cabinet_lines;
create policy "members add cabinet lines" on public.cabinet_lines
  for insert with check (public.is_member() and updated_by = auth.uid());
drop policy if exists "members change cabinet lines" on public.cabinet_lines;
create policy "members change cabinet lines" on public.cabinet_lines
  for update using (public.is_member()) with check (public.is_member() and updated_by = auth.uid());

-- ── Phase 3: read-only share links ─────────────────────────────────────────
-- A project with a share_token is viewable (read-only) by ANYONE holding the
-- exact token — via the RPC below only. RLS stays closed; clearing the token
-- revokes the link instantly. Members create/clear it through the normal
-- "members update projects" policy.
alter table public.projects add column if not exists share_token text unique;
-- what the link shows: only the panel (every link until somebody chooses otherwise), or the cabinet too
alter table public.projects add column if not exists share_view text not null default 'panel' check (share_view in ('panel', 'cabinet'));

-- The ONLY anonymous door: exact-token lookup returning just what the viewer
-- needs (never listable, no member/owner data beyond the display name).
-- With 'panel' the cabinet stays here, with everything that belongs to it: hiding it in the browser would not be enough.
-- `library` and `catalog` (the shared library_items, a members-only table) carry only the parts that what is
-- shown refers to: every `lib_key` of the panel, and any `lib_key` inside the cabinet when that is shown.
drop function if exists public.shared_project(text); -- `create or replace` can't add a column to the answer
create function public.shared_project(token text)
returns table (name text, layout jsonb, library jsonb, catalog jsonb, updated_at timestamptz, cabinet_pictures jsonb)
language sql security definer stable set search_path = public as $$
  with shown as (
    select p.name, p.library, p.updated_at,
      case when p.share_view = 'cabinet' then p.layout else p.layout - 'cabinet' end as layout
    from public.projects p
    where p.share_token is not null and p.share_token = token
  ), used as (
    select e->>'lib_key' as key from shown s, jsonb_array_elements(coalesce(s.layout->'elements', '[]'::jsonb)) e
    union
    select unnest(array[g->>'lib_key', g->>'cap_start_key', g->>'cap_end_key'])
    from shown s, jsonb_array_elements(coalesce(s.layout->'groups', '[]'::jsonb)) g
    union
    select k #>> '{}' from shown s, jsonb_path_query(s.layout, '$.cabinet.**.lib_key') k
  )
  select s.name, s.layout,
    (select coalesce(jsonb_object_agg(l.key, l.value), '{}'::jsonb)
     from jsonb_each(s.library) l where l.key in (select u.key from used u)),
    (select coalesce(jsonb_object_agg(li.lib_key, to_jsonb(li) - 'created_by'), '{}'::jsonb)
     from public.library_items li where li.lib_key in (select u.key from used u)),
    s.updated_at,
    (select c.pictures from public.cabinets c where c.id::text = s.layout->'cabinet'->'drawing'->>'id')
  from shown s
$$;
revoke all on function public.shared_project(text) from public;
grant execute on function public.shared_project(text) to anon, authenticated;

-- ── Phase 3: audit log — who did what, when (team activity trail) ────────────
-- Append-only. Survives project deletion (project_id → null on delete) so a
-- delete stays auditable; project_name is snapshotted for that case. Written
-- best-effort by the client (team-trust model, same as revisions).
create table if not exists public.project_events (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid references public.projects (id) on delete set null,
  project_name text not null default 'Untitled',
  actor        uuid references public.profiles (id),
  action       text not null,          -- created | saved | duplicated | deleted | shared | unshared
  detail       text,                   -- optional (e.g. copy source/target)
  at           timestamptz not null default now()
);
create index if not exists project_events_project_idx on public.project_events (project_id, at desc);
create index if not exists project_events_at_idx on public.project_events (at desc);

alter table public.project_events enable row level security;
drop policy if exists "members read events" on public.project_events;
create policy "members read events" on public.project_events
  for select using (public.is_member());
drop policy if exists "members add events" on public.project_events;
create policy "members add events" on public.project_events
  for insert with check (public.is_member() and actor = auth.uid());
-- no update/delete policies: the audit trail is append-only.

-- ── who did it, and when: the database says it, not the browser ──────────────
-- The rules above decide who may write a row, these what must be true in it. Without a signed-in person (the SQL editor,
-- a restored backup) everything stays as it is given.
create or replace function public.stamp_project()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.updated_by := auth.uid();
    return new;
  end if;
  new.owner := old.owner; -- who made it may delete it, so nobody takes that over
  new.created_at := old.created_at;
  if new.updated_by is distinct from old.updated_by or new.layout is distinct from old.layout then
    new.updated_by := auth.uid(); -- moving it into a folder or sharing it is not saving it
  end if;
  return new;
end $$;
drop trigger if exists stamp_project on public.projects;
create trigger stamp_project before insert or update on public.projects
  for each row execute function public.stamp_project();

create or replace function public.stamp_folder()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.owner := old.owner; end if;
  return new;
end $$;
drop trigger if exists stamp_folder on public.folders;
create trigger stamp_folder before update on public.folders
  for each row execute function public.stamp_folder();

-- the history keeps the newest 20, and the log is read by time: a wrong clock must not push the right ones out
create or replace function public.stamp_revision()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.saved_at := clock_timestamp(); end if;
  return new;
end $$;
drop trigger if exists stamp_revision on public.project_revisions;
create trigger stamp_revision before insert on public.project_revisions
  for each row execute function public.stamp_revision();

create or replace function public.stamp_event()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.at := clock_timestamp(); end if;
  return new;
end $$;
drop trigger if exists stamp_event on public.project_events;
create trigger stamp_event before insert on public.project_events
  for each row execute function public.stamp_event();

-- =====================================================================
-- System status — small key/value heartbeats (RISK_REVIEW R4-1)
-- Written ONLY by server-side jobs with the service role (which bypasses RLS);
-- members can read. First use: the nightly backup job upserts key 'backup' =
-- {file, projects, bytes} + updated_at after each successful upload, and the app
-- shows admins a "Backup: N h ago" chip that turns red when it goes stale — so a
-- stopped backup (schedule disabled, secret expired, job failing) can't go unnoticed.
-- =====================================================================
create table if not exists public.system_status (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.system_status enable row level security;
drop policy if exists "members read status" on public.system_status;
create policy "members read status" on public.system_status
  for select using (public.is_member());
-- no insert/update/delete policies: only the service role (the backup job) writes.

-- ───────────────────────── rights on the tables ─────────────────────────
-- The policies above decide about rows, these about tables. Supabase used to give them to every new table by itself;
-- newer projects don't, and there the app would only get "permission denied".
grant select, insert, update, delete on
  public.allowed_emails, public.projects, public.project_revisions, public.project_events,
  public.folders, public.library_items, public.system_status
  to authenticated, service_role;
grant select on public.profiles to authenticated, service_role; -- and update of display_name, see above
grant select, insert on public.cabinets to authenticated; -- and update of hidden_at, see above
grant select, insert, update on public.cabinet_lines to authenticated;
grant select, insert, update, delete on public.cabinets, public.cabinet_lines to service_role;

-- ───────────────────────── who can get in now ─────────────────────────
-- The answer you see after Run. To change it: supabase/README.md, "Who can get in".
select coalesce(u.email, a.email) as email,
  case when a.email is null then 'NO, not on the list' when u.id is null then 'yes, has not signed in yet' else 'yes' end as "can get in",
  case when p.is_admin then 'admin' else '' end as admin
from public.allowed_emails a
  full join auth.users u on lower(u.email) = lower(a.email)
  left join public.profiles p on p.id = u.id
order by a.email is null, 1;
