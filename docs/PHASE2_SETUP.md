# Phase 2 — setup & provisioning (Slice 1)

The Slice-1 **code** (auth gate, cloud-saved projects, local fallback) is in the repo and builds. To
turn the cloud features **on** you do these account-level steps once. Until they're done, the app runs in
**local mode** (full editor, local JSON save/open, no sign-in) — nothing breaks.

Order matters: **host first** (so OAuth callbacks have a stable domain), then Supabase, then env.

---

## 1. Host the editor on Cloudflare Pages

1. [Cloudflare dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** →
   **Connect to Git** → pick **`cabinet-layout-generator-v2`**.
2. Build settings:
   - **Framework preset:** None / Vite
   - **Build command:** `npm ci && npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `web`
3. Deploy. Note the URL, e.g. `https://cabinet-layout-generator-v2.pages.dev` — this is your **app domain**.
   (SPA routing is handled by `web/public/_redirects`.)

> The ezdxf **service stays on Render** — create a service from this repo's `service/render.yaml` (or reuse
> the Phase-1 one), and put its URL in `VITE_DXF_SERVICE_URL` below.

## 2. Create the Supabase project + schema

1. [supabase.com](https://supabase.com) → **New project** (free tier). Copy from **Settings → API**:
   **Project URL**, **anon public key**, **service_role key** (keep the service_role secret).
2. **SQL Editor** → paste all of [`supabase/schema.sql`](../supabase/schema.sql) → **Run**.
3. **Seed the allowlist** (SQL Editor — service role bypasses RLS):
   ```sql
   insert into public.allowed_emails (email) values
     ('you@example.com'),
     ('teammate@example.com');
   ```

## 3. Enable OAuth providers

In Supabase **Authentication → Providers**, enable **GitHub** (quickest) and/or **Google**:

- **GitHub:** create an OAuth App at GitHub → *Settings → Developer settings → OAuth Apps*.
  - **Homepage URL:** your Pages URL.
  - **Authorization callback URL:** `https://<your-project>.supabase.co/auth/v1/callback`
    (Supabase shows the exact value on the provider page.) Paste the Client ID/Secret into Supabase.
- **Google:** same idea via Google Cloud Console → OAuth client (Web). Use the same Supabase callback URL.

In Supabase **Authentication → URL Configuration**, set **Site URL** to your Pages URL and add
`http://localhost:5180` to **Redirect URLs** (for local dev).

## 4. Bootstrap the first admin

After you sign in once (so your profile row exists), in the SQL Editor:
```sql
update public.profiles set is_admin = true where email = 'you@example.com';
```
Admins can then manage `allowed_emails` from SQL/queries (a UI for it can come later). A colleague can sign in before or
after their email is on the list, both work (since the schema of 2026-12-25, see "Access list" below).

## 5. Wire the env vars

**Local dev** — create `web/.env` (gitignored):
```
VITE_DXF_SERVICE_URL=http://localhost:8000
VITE_SUPABASE_URL=https://<your-project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

**Cloudflare Pages** — *Settings → Environment variables* (Production + Preview):
```
VITE_DXF_SERVICE_URL = https://<your-render-service>.onrender.com
VITE_SUPABASE_URL     = https://<your-project>.supabase.co
VITE_SUPABASE_ANON_KEY = <anon public key>
```
Re-deploy after setting them (Vite inlines env at build time).

**Render (service CORS)** — set `ALLOWED_ORIGINS` to include your Pages URL:
```
ALLOWED_ORIGINS = https://cabinet-layout-generator-v2.pages.dev,http://localhost:5180
```

## 6. Keep-alive (avoid the 7-day pause)

Add repo **secrets** (Settings → Secrets and variables → Actions): `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
The [`keepalive.yml`](../.github/workflows/keepalive.yml) workflow then asks Supabase for something five times a day
(and fails, with GitHub's email, if the secrets are absent or nobody answers).

> This makes a pause less likely, it can't rule it out. Supabase sends the owner of the project an **email about a week
> before** it pauses it: open the project in the dashboard then. A paused project comes back with **Resume project**, nothing is lost.

---

## Verify

1. Open the Pages URL → you get the **sign-in screen**. Sign in with an **allow-listed** email → set a
   display name → the account chip shows it.
2. **Save** the demo layout → refresh → **Open…** → it comes back (validates on load).
3. Sign in with a **non-allow-listed** email → "not on the access list" screen; it can read nothing.
4. A second allow-listed teammate sees your saved layout in **Open…** (shared, last-write-wins).
5. With env unset locally, the app still runs in **Local mode** and the **⬇ / ⬆ JSON** buttons round-trip a
   layout — the graceful-degrade path.

> **Never** put the `service_role` key in the frontend, Cloudflare, or this repo. The browser only ever
> uses the **anon** key; the service_role key is for the ezdxf service (Slice 2, below).

---

# Slice 2 — durable + shared equipment library, secured service

Makes uploaded-DXF parts **durable** (survive Render restarts) and optionally **shared** across projects,
and turns the ezdxf service into an **authenticated** endpoint. All steps are additive; if you skip them,
the app keeps working exactly as Slice 1 (uploads stay per-project + ephemeral, service stays open).

### 1. Storage bucket + table
1. Supabase → **Storage → New bucket** → name **`equipment`**, **Private**.
2. Supabase → **SQL Editor** → re-run [`supabase/schema.sql`](../supabase/schema.sql) (it's idempotent —
   adds the new `library_items` table + policies; existing tables are untouched).

### 2. Render env (the ezdxf service)
On your **`cabinet-ezdxf-*`** service → **Environment**, add:
```
SUPABASE_URL         = https://kfxhtqeooxvmikcgmfkc.supabase.co
SUPABASE_SERVICE_KEY = <service_role key>   ← Supabase → Settings → API (SECRET; server-side only)
SUPABASE_BUCKET      = equipment
```
> Leave **`SUPABASE_JWT_SECRET` unset for now** — that's the auth switch (step 4).

### 3. Deploy the new frontend
Push lands on Cloudflare automatically. The app now sends the auth token and offers the **"Add to the
shared library"** checkbox on upload.

### 4. Flip on auth (after step 3 is live — clean cutover)
On Render add `SUPABASE_JWT_SECRET = <JWT secret>` (Supabase → Settings → API → **JWT Secret**) → save
(Render redeploys). From now the service **rejects requests without a valid token**.

### Verify Slice 2
1. **Upload** an equipment DXF → confirm modal shows the picture + size → tick **"Add to the shared
   library"** → Add. It appears under *Uploaded parts*.
2. **Restart** the Render service → still **Export DXF** that part (block pulled from Storage).
3. Open a **different project** / sign in as a **second teammate** → the shared part is there.
4. Upload another with the checkbox **off** → it shows only in *this* project.
5. (Optional) `curl` `/export` without a token after step 4 → **401**.

## Slice 3 — history + nightly backup (RISK_REVIEW R1)

### 1. Schema (once)
SQL Editor → run the full `supabase/schema.sql` again (idempotent). This adds `project_revisions`
+ RLS + the keep-last-20 trigger. From the next Save, every project records history (⟲ in Open).

### 2. Private backups bucket (once)
Supabase → **Storage** → **New bucket** → name `backups`, **Private** → Create.

### 3. GitHub Actions secret (once)
Repo → Settings → Secrets and variables → **Actions** → New repository secret:
- `SUPABASE_SERVICE_KEY` = the **service_role** key (Supabase → Settings → API — same value as on
  Render; never in code or the frontend). `SUPABASE_URL` should already exist from the keep-alive.

### Verify
Actions → **Nightly backup** → *Run workflow* → green → Storage → `backups/backup-<day>.json`
exists and contains your projects. Then: Save a project twice → Open → **⟲** shows both revisions →
Restore the older one → the editor shows it as **● unsaved** → Save keeps it.

## Folders (team-shared layout grouping)

One-time: SQL Editor → run the full `supabase/schema.sql` again (idempotent). This adds the
`folders` table, `projects.folder_id`, and RLS. Then in **Open**: **+ New folder**, drag layouts in
with each row's **▾ move**, rename/delete folders. Deleting a folder keeps its layouts (moved to
Unfiled). Nothing else to configure.

## Phase 3 — share links + audit log (one schema re-run covers both)

The share-link viewer and the audit-log **code** ship in the app; they stay inert until the schema is
re-run once.

1. **Schema (once):** SQL Editor → run the full `supabase/schema.sql` again (idempotent). This adds:
   - `projects.share_token` + the `shared_project(token)` **SECURITY DEFINER** RPC (anonymous, exact-
     token, read-only) — powers the **Share** button's revocable read-only links.
   - the `project_events` table + RLS (append-only; `project_id` → null on delete so deletions stay
     auditable) — powers the **Activity** trail in the History (⟲) dialog.
2. **Verify — share:** open a saved project → **Share** → *Create link* → *Copy* → paste it into a
   private window. You see the read-only viewer (drawing + PDF/PNG). Click **Revoke** → reload the
   private tab → "This link isn't valid".
3. **Verify — audit:** Save a project, then open its **⟲ History** → the **Activity** section lists
   *created / saved / shared* with who + when.

> Nothing on Render/Cloudflare changes for this step — it's a Supabase-schema-only addition.

## Backup health chip (admins) — one schema re-run

Admins see a **"Backup: N h ago"** chip next to their name in the toolbar. It turns **red** when the
newest backup is over 2 days old (or none has ever reported), so a stopped nightly backup can't go
unnoticed. Clicking it opens the **Nightly backup** workflow on GitHub. Members never see it.

1. **Schema (once):** SQL Editor → run the full `supabase/schema.sql` again (idempotent). This adds the
   `system_status` table + RLS (members read; only the backup job's service role writes).
2. **Fill it now:** GitHub → **Actions** → **Nightly backup** → **Run workflow**. The log ends with
   `Heartbeat recorded: …`. (Before step 1 it logs a yellow warning instead — the backup itself still
   succeeds.)
3. **Verify:** reload the app as an admin → the chip reads **Backup: just now** in green.
   - Until step 1 is done the chip reads **Backup: unknown** (amber).
   - Only users with `profiles.is_admin = true` see it (see supabase/README.md for the bootstrap).

> If the chip ever goes red: open it → check the latest run. Common causes: GitHub disabled the
> schedule after 60 quiet days (the monthly **cabinet-backup-watchdog** task re-enables it), or a
> secret was rotated. See RISK_REVIEW Round 4.

## Access list — one schema re-run (2026-12-25)

A colleague who signed in **before** their email was on the list stayed locked out for good. The new schema lets them in as
soon as the email is added, and once for everybody this has happened to already. It also narrows the own profile to the
display name, and gives the app its rights on the tables itself, which a new Supabase project no longer does.

1. **Schema (once):** SQL Editor → run the full `supabase/schema.sql` again (idempotent). No layout, part or person is changed.
2. **Look who is an admin.** Only people you know should be in the answer:
   ```sql
   select email, display_name from public.profiles where is_admin;
   ```
   Somebody who shouldn't be there: `update public.profiles set is_admin = false where email = '…';`
3. **Verify:** add an email whose owner has seen "This email isn't on the access list". They press **Check again** on that
   page, and the editor opens.

> Taking an email off `allowed_emails` does **not** lock its owner out: the list is read when somebody gets access, not
> later. See RISK_REVIEW R6-27.

## Security hardening (fail-closed service)

One env change on Render makes the service **fail closed** — a missing `SUPABASE_JWT_SECRET` returns
**503** instead of silently opening `/upload` · `/export` · `/block`.

1. **Render** → the `cabinet-ezdxf-*` service → **Environment** → add:
   ```
   REQUIRE_AUTH = 1
   ```
   (Keep `SUPABASE_JWT_SECRET` set — that's what's being protected.) Save → redeploy.
2. **Verify:** `GET https://<svc>.onrender.com/health` → `{"auth": true, "require_auth": true}`.
   If you ever see `"auth": false, "require_auth": true`, the service is (correctly) 503-ing because
   the secret went missing — a config alarm, not an outage of the whole app (in-browser exports still
   work).
3. **CSP:** the SPA ships security headers + a Content-Security-Policy via `web/public/_headers` (applied
   automatically by Cloudflare Pages). After a deploy, sanity-check a **preview** URL — sign-in, save,
   DXF export, and a **share link + its PDF download** should have no console CSP violations. Rationale
   + full matrix: [SECURITY_HARDENING.md](SECURITY_HARDENING.md).
4. *(Optional, low-impact)* **Supabase → Authentication** → lower the **access-token (JWT) expiry** from
   3600 → ~900 s to shrink the window a de-provisioned member's still-valid token works against the
   service. Config-only; users aren't logged out (the SDK auto-refreshes).
