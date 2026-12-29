# Supabase

`schema.sql` is the **whole backend**, idempotent — **re-run the entire file** whenever it changes
(never apply partial diffs). It sets up, all under **RLS** that gates every table on being
allow-listed: **email allowlist** + **profiles** · **projects** (each layout one `jsonb` blob) +
**project_revisions** (last-20 history) + **project_events** (append-only audit log) + **folders** ·
**system_status** (heartbeats the nightly backup writes; powers the admin backup-age chip) ·
the shared **library_items** catalog · **cabinets** (rows never change; big pictures) +
**cabinet_lines** (saved text lines per series) · **share tokens** + the `shared_project(token)` anonymous
read-only RPC. Helper functions `is_member()` / `is_admin()` are `SECURITY DEFINER`.

`test_schema.sql` runs `schema.sql` twice on an empty Postgres and tries every rule: as a colleague, an admin, somebody who
isn't on the list, a visitor, the backup job. CI does it on every push. **A new table or rule needs a line there.**
`test_update.sh` runs it over every older version of itself with a layout inside, as a real project does.

## Apply it

1. Create a free Supabase project → copy its **Project URL**, **anon key**, and **service_role key**.
2. Open **SQL Editor** → paste all of `schema.sql` → **Run**.
3. **Seed the allowlist** (service role bypasses RLS, so do this in the SQL editor):
   ```sql
   insert into public.allowed_emails (email) values
     ('you@example.com'),
     ('teammate@example.com');
   ```
4. Enable **Auth → Providers**: GitHub (quickest) and/or Google. Set the redirect/callback to your
   Cloudflare Pages URL **and** `http://localhost:5180` for local dev.
5. **Bootstrap the first admin** (after that person signs in once so their profile exists):
   ```sql
   update public.profiles set is_admin = true where email = 'you@example.com';
   ```

## Who can get in

Who is on the list, and a change counts at once. In the SQL Editor (it always works, also when you have locked yourself out),
let somebody in, also one who has tried to sign in already:
```sql
insert into public.allowed_emails (email) values ('teammate@example.com');
```
Lock somebody out:
```sql
delete from public.allowed_emails where lower(email) = lower('teammate@example.com');
```
- What they made stays. With the email back on the list everything is as it was, an admin is an admin again.
- A share link is for everybody who has it. In the app: **Share** → **Revoke link**, for each layout they shouldn't see any more.
- To see the list: run `schema.sql` again, it ends with it.

## The frontend

Set its env (`web/.env` locally, Cloudflare Pages env in prod):
```
VITE_SUPABASE_URL=...        # Project URL
VITE_SUPABASE_ANON_KEY=...   # anon/publishable key (safe in the browser)
```

> The **service_role key never goes in the frontend or this repo** — it bypasses RLS. It's only used
> server-side: the ezdxf service (read/write Storage blocks) and the nightly-backup Action.

Full click-by-click provisioning (OAuth apps, Cloudflare, Render CORS) lives in
[`docs/PHASE2_SETUP.md`](../docs/PHASE2_SETUP.md).
