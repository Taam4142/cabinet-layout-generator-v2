# Risk review — Cabinet Layout Generator (Phase 2)

_Review date: 2026-07-02 · reviewed against `main` @ `f4ac768`._

A whole-project health check: what's solid, what can hurt us (ranked by expected real-world
damage), and how to fix each item. The **actionable priority list lives in
[ROADMAP.md](../ROADMAP.md)**; this file holds the full reasoning so future contributors know
*why* each item exists. When an item ships, mark it ✅ here and remove it from the roadmap.

---

## 1. What's genuinely solid (don't break these)

- **One JSON model as the single source of truth.** Everything — editor canvas, SVG/PDF/PNG,
  DXF, BOM — derives from the model. Exports never read the canvas. This is why the tool stays
  correct as it grows; keep it that way (CLAUDE.md §5).
- **Three renderers that must agree** (`web/src/render/toSvg.ts`, `web/src/editor/FabricStage.tsx`,
  `service/dxf_build.py`). Every rendering bug so far (giant rotated tags, label overflow, hidden
  set numbers, stopper masking) was one renderer drifting from the others. Any drawing change
  must land in **all three**, and the constants (tag fonts, gaps) are shared/mirrored on purpose.
- **Pure, tested core.** ~80 web unit tests over re-flow, rows, packing, geometry, BOM, validation;
  service harnesses (`test_build.py`, `test_auth.py`, `test_upload_rail.py`) for the assembler,
  JWT auth, and rail-datum capture.
- **The §0 law is enforced in practice.** Unknown BOM fields render "-", never guessed; the
  rail line from the DXF origin is *shown for confirmation*; estimated sizes carry `confirm:true`
  flags all the way into the BOM (`*`).
- **Free-tier degradation paths all exist.** No Supabase env → local-only mode + JSON
  download/upload; ezdxf asleep → everything except DXF still works; Storage-backed blocks
  survive Render restarts; a missing block is a clear 422, not an opaque 500.

---

## 2. Top risks, ranked by expected damage

### R1 — A whole drawing can be lost in one save (no history, no backup)  ✅ FIXED

**Why it's the #1 risk.** Each project is **one jsonb row, overwritten in place** on every Save
(`public.projects.layout`). Supabase's free tier has **no point-in-time recovery**, and RLS lets
**any member update any project** (`schema.sql` — "members update projects", by design:
team-shared, last-write-wins). So the mundane failure story is: a teammate opens the wrong
project — or an empty/broken local state — and hits **Save**. The previous drawing is gone,
permanently, with no way back. The drawings are now the most valuable data in the system;
everything else (parts, service, hosting) is recoverable by re-uploading or redeploying.

**How it was fixed (two complementary layers, shipped 2026-07-03):**
1. **Project revisions** — `project_revisions` (layout+library snapshot, saved_by/at), written on
   every save, trimmed to the last 20 per project by a SECURITY DEFINER trigger (append-only RLS:
   members read/insert, no update/delete). The Open dialog's **⟲ History** restores any revision
   *into the editor as unsaved work* — the live row is untouched until a normal (guarded) Save.
   Deleting a project cascades its history away — deletion is covered by layer 2.
2. **Nightly backup** — `.github/workflows/backup.yml` (cron 19:23 UTC ≈ 02:23 Bangkok) dumps
   projects + library_items + allowed_emails via PostgREST (service key from an Actions secret)
   into the **private Storage bucket `backups`**, one file per day-of-month (~30 rolling restore
   points, zero cleanup). Deliberately NOT a GitHub artifact — the repo is public.

### R2 — Silent work loss in the browser (no unsaved-changes guard)  ✅ FIXED

**Why.** There was **no `beforeunload` handler** — only the "New" button asked for confirmation,
and **Open discarded unsaved edits with no warning at all**. Close the tab, hit Back, or a
Windows-update reboot with unsaved edits → everything since the last Save vanished silently.
Undo history is in-memory only.

**How it was fixed.** Dirty = snapshot comparison: what a save persists (model + project-local
lib via `projectLocal()`) is serialized (`snapshot` memo in `App.tsx`) and compared against the
baseline taken at the last save/open/new — so undoing back to the saved state reads clean again.
While dirty: an "● unsaved" toolbar chip, a `beforeunload` leave-warning, confirm dialogs on
New/Open, and a **debounced localStorage draft** (`web/src/store/draft.ts`) that survives a crash;
next launch offers a restore (deferred until the shared catalog loads so validation can resolve
shared parts), and a restored draft **stays dirty** until actually saved. The JSON ⬇ download
also marks clean (it *is* the local-mode save). Draft is best-effort (quota errors swallowed).
_One slot for all tabs and no saved version turned out to lose work: see R6-5._

### R3 — Concurrent edits silently clobber (last-write-wins)  ✅ FIXED

**Why.** Two people can open the same project; whoever saves last wins, silently. Distinct from
R1 (bad single save) — this is the *concurrent* case, and it grows with the team.

**How it was fixed.** `loadProject` returns the row's `updated_at` as a base; `saveProject` does a
**compare-and-set** (`update(...).eq("id", id).eq("updated_at", base)`) — atomic, no TOCTOU race.
If 0 rows match and the row still exists, it's a conflict: the store returns
`{ conflict: { updatedAt, updatedByName } }` and the UI warns "⚠ <name> saved this at <time>, after
you opened it" with **overwrite** (re-save using the server's version as the new base) or **abort**
(keep editing, nothing saved/lost). **"saved by <name> <when>"** shows in the top bar and every Open
row (embeds `profiles!projects_updated_by_fkey`). Restored drafts used to save unconditionally (base
null), accepted here as an edge case; a refresh made it an everyday one, fixed in R6-5. Not yet done (optional): realtime presence ("<name> has this open now").

### R4 — The DXF service accepts unbounded uploads  ✅ FIXED

**Why.** `/upload` does `await file.read()` with **no size cap** (`service/app.py`). A huge or
accidental wrong file gets read fully into memory on a **512 MB free Render instance** — one
request can OOM-kill the service for everyone (real equipment DXFs are < 1 MB).

**How it was fixed.** `/upload` now reads the body in 256 KB chunks and 413s once it passes a
20 MB cap (`MAX_UPLOAD_BYTES` in `service/app.py`) — memory stays bounded, one bad file can't OOM
the instance.

### R5 — Deleting a shared part quietly breaks other projects  ✅ FIXED (mitigated; really fixed in R6-8)

**Why.** The library ✕ delete warns only if the part is placed **in the currently open layout**
(`App.tsx` — `deleteLibraryPart`). A shared part used by five *saved* projects can be deleted with
no hint; those projects then open with unresolved red placeholders and **can't DXF-export** the
missing block. (Storage objects are never garbage-collected, so the block bytes still exist —
but nothing references them.)

**How it was fixed (mitigated).** The delete confirm now warns for **shared** parts that they may
be used by other saved projects (and that placements would break) — plus the current-layout check
now includes set caps. Still a **static** warning, not an exact cross-project scan; an accurate
count would need a Postgres RPC over the `layout` jsonb (future refinement). The Storage block is
never deleted with the `library_items` row — old exports/projects can still reference it.

### R6 — Slow leak: orphaned per-instance library items  ✅ FIXED

**Why.** "Add label plate" and custom parts **mint a per-instance lib item** (`lbl_*`, custom
keys) stored in the project's local library. Deleting the placed element (`deleteSelected` →
`deleteEntity`) removes the *elements* but never the lib item — so dead entries accumulate in the
project jsonb forever. Harmless short-term; bloat and confusion long-term.

**How it was fixed.** `cleanProjectLocal(model, library, sharedKeys)` (used by `saveProject`) drops
project-local **label_plate/custom** items no element/group/cap references — self-healing on the
next save. Uploaded DXF parts are always kept (even unplaced), so an upload-then-save-before-place
never loses a part. Tested in `persist.test.ts`.

---

## 3. Warning spots (watch; low effort, not urgent)

- ✅ **CI now runs the assembler harness** (2026-07-03). `service/test_build.py` was rewritten to
  build a **synthetic sample DXF in memory** (no OneDrive dependency, no proprietary file committed),
  so it — plus `test_auth.py` and `test_upload_rail.py` — run in CI on every push. WIPEOUT / rotation /
  set-cap / tag / block-count regressions now fail CI, not just my local run.
- **Render free-tier monthly hours.** Keep-alive (`keepalive.yml`) correctly targets **Supabase**
  (free projects pause after ~7 idle days). Render cold-start is tolerated by design ("waking
  service…") — but Render free also has **monthly instance-hour limits**. If DXF export starts
  failing near month-end, check the Render dashboard quota before debugging code.
- **Docs drift.** `guide.html` and README screenshots predate: categories 1–8, the BOM, rail-line
  capture, label plates, the regrouped toolbar. Refresh once features settle.
- **`App.tsx` is ~800 lines** and absorbs every feature (toolbar, modals, sidebar, panels).
  The model/core stays clean; the shell is accreting. Split into components (Toolbar, LibrarySidebar,
  PropertiesPanel, modals) before it gets genuinely painful.
- **GitHub rename residue.** The account renamed `Taamrock04` → `Taam4142`; local git remotes are
  updated, but Cloudflare Pages / Render deploy via the old-name **redirect**. Works today —
  reconnect the integrations to the new name at an idle moment so a future redirect change doesn't
  silently stop deploys.
- **Admin ops are SQL-only.** Adding a teammate means inserting into `allowed_emails` in the SQL
  editor. Fine at this team size; an admin page is a Phase-3-ish nicety.
- **Supabase key rotation.** The service verifies both HS256 (legacy shared secret) and asymmetric
  JWKS tokens. If Supabase rotates keys or the project migrates signing schemes, update
  `SUPABASE_JWT_SECRET` on Render; `/health` (`{storage, auth}`) plus the specific 401 reasons
  ("signature mismatch…") are the diagnosis tools.

---

## 4. Priority order (mirrors ROADMAP.md)

| # | Item | Fixes | Effort |
|---|------|-------|--------|
| 1 | ✅ `beforeunload` dirty-guard (+ localStorage draft) — shipped 2026-07-02 | R2 | done |
| 2 | ✅ Multi-user safety: last-saved-by + stale-save warning — shipped 2026-07-02 | R3 | done |
| 3 | ✅ Project revisions (last 20 saves) + nightly backup Action — shipped 2026-07-03 | R1 | done |
| 4 | ✅ Upload size cap on the service — shipped 2026-07-03 | R4 | done |
| 5 | ✅ Assembler harness in CI (synthetic sample) — shipped 2026-07-03 | CI gap | done |
| 6 | ✅ Shared-part delete: cross-project warning (static) — shipped 2026-07-03 | R5 | done |
| 7 | ✅ Orphaned lib-item cleanup on save — shipped 2026-07-03 | R6 | done |
| 8 | Guide/README refresh · `App.tsx` split | drift | when convenient |

Items 1–3 share one theme: **protect the drawings** — now the most valuable thing in the system.

---

# Round 2 — review date 2026-07-16 · reviewed against `main` @ `7236c2c`

Everything planned has now shipped (Phases 1–3 + the drawing-output pipeline). This round
audits the surface added since 2026-07-02: **anonymous share links**, the **public-ish
`GET /block/{id}`** endpoint, the bundle export, the SVG linework embedding, the sheet/BOM
renderers and the App split.

## R2-1. Shared SVG could execute script in a viewer's browser — ✅ FIXED (2026-07-16)
The highest-severity finding. `svg_ref` (a part's uploaded drawing) is embedded verbatim into
export SVGs — and share links render layouts in **anonymous visitors'** browsers. A layout JSON
can be hand-edited and ⬆-imported, so a malicious/compromised member could plant
`<image onload="…">` in a part and share the link: stored XSS on anyone who opens it.
**Fix shipped:** (1) `render/embedSvg.ts` sanitizes every embed — strips `<script>`,
`<foreignObject>`, all `on*=` handler attributes and `javascript:` hrefs (tested);
(2) the share viewer now renders the drawing through an `<img>` data URI, an execution-free
context by construction (defence in depth). Model *text* (tags/labels/titles) was already
escaped everywhere (`esc()` in toSvg/page).

## R2-2. Share-token design — reviewed, sound (accepted)
- Token = 32 crypto-random bytes (base64url, 2^256) — unguessable, never listable; the RPC
  answers only an exact match, `SECURITY DEFINER` + pinned `search_path`, `revoke … from public`,
  and returns only that layout + the catalog items it references.
- Anyone with the link can view until revoked (Google-Docs model — chosen deliberately);
  revoke = clear the token, instant.
- Any allow-listed member can share/revoke any project (matches the existing "any member can
  edit any project" team-trust model).
- **Residual (recorded):** a shared link can be re-fetched by bots (egress on the free tier —
  layouts with many project-local uploads carry their `svg_ref` strings). Trigger to act:
  Supabase egress alerts → add a tiny edge cache or move share reads behind Cloudflare caching.

## R2-3. `GET /block/{id}` — reviewed, sound (accepted)
JWT-guarded like `/export`; block ids are regex-validated (path-traversal tested in
`test_block.py`); ids are uuid4-unguessable. Any member can fetch any block — same trust model
as the shared catalog itself. Residual DoS/egress risk is the same class as `/upload` (already
size-capped) — free-tier alarms are the trigger.

## R2-4. Linework embedding: size/perf on big sets — ✅ FIXED (2026-07-16)
Each set member duplicated the part's SVG string; the trigger fired on the FIRST real project
(750×1060, ~300 placements): the PDF export froze the engineer's browser. **Fix shipped:** the
embed is now define-once/use-many — each distinct part becomes one `<defs>` entry
(`buildPartDef`), every placement a one-line `<use>` (`placePartUse`), and the sanitizer/
recolour regexes run once per part instead of once per placement. Measured on a 299-placement
stress model with 160-path parts: export SVG 197 KB vs ~5.5 MB before (28×), compose 10 ms,
svg2pdf 0.95 s, PDF 305 KB with the linework verified rendering in all three consumers
(svg2pdf, the `<img>`/PNG path, the share viewer).

## R2-5. Monochrome mapping edge (recorded)
`embedSvg` recolours hex colours (attr + CSS forms). ezdxf emits hex today; if a future ezdxf
emits `rgb()`/named colours they'd pass through coloured (cosmetic only). One regex each if it
ever shows up.

## R2-6. What was checked and found already safe
- Crash-draft localStorage writes are fully try/catch-guarded (quota overflow can't loop-crash).
- Bundle export fails loudly on a missing block; never ships an incomplete ZIP.
- The App split was pure movement (browser-smoke-tested), and the hook captures fresh state per
  render exactly as the inline code did.
- Sheet/BOM/cap-height renderers are pure + tested; the em↔cap conversion is asserted in CI.
- `jszip` (MIT, ubiquitous) is the only new runtime dependency; pinned via package-lock.

---

# Round 3 — VibeSec security review · 2026-07-21 · reviewed against `main` @ `d94bed6`

A focused security audit (access control, XSS, SSRF/path, auth/JWT, upload, secrets, CSRF, headers)
after the anonymous share surface + block endpoint shipped. **Overall posture: strong (8.2/10)** —
RLS on every table, JWT `aud`/`exp`/alg-family checks (no `alg:none`, no RS/HS confusion), secrets
server-only, exact-token share RPC, `/block/{id}` regex, size-capped parse-validated upload, no raw
SQL, no cookie-CSRF surface. Findings below are hardening / two operational gaps — none outsider-
exploitable today. **The actionable HOW (exact file/code/test/deploy) lives in
[SECURITY_HARDENING.md](SECURITY_HARDENING.md); this is the ranked register.**

- **M1 — service fails OPEN if `SUPABASE_JWT_SECRET` unset** (MEDIUM) — ✅ FIXED (2026-07-21): `REQUIRE_AUTH=1`
  flag → 503 when the secret is missing; `/health` reports it; set in `render.yaml`. Set on Render.
- **M2 — `/export` doesn't validate `block_ref`** (LOW–MED) — ✅ FIXED (2026-07-21): validation centralized in
  `store.py` (`InvalidBlockId`); every path/put/exists checks; `/export` maps it to 400. Harness-tested.
- **M3 — no CSP / security headers** on the SPA (MEDIUM, defense-in-depth) — ⏳ SHIPPED (2026-07-21):
  `web/public/_headers` CSP + headers; app + all 4 export paths verified clean under CSP locally;
  connect-src/OAuth/share-viewer PDF still to verify on a Cloudflare preview.
- **M4 — SVG sanitizer is regex-based and load-bearing** on the anon share-viewer PDF path (LOW–MED).
  Fix (OPTIONAL, after CSP): DOMPurify at the browser-only entry points; keep the regex baseline. → Commit 3.
- **L1 — de-provisioned member keeps *service* access until token `exp`** (LOW). ✅ Closed 2026-12-25 → R6-30 (it was
  more than that: their access to the layouts too, and for good).
- **L2 — Supabase JWT in `localStorage`** (LOW, SDK default). Mitigated by CSP (M3). Accepted.
- **Shared-tenancy** (any member reads/edits/deletes any project) — by design, not a vuln. Recorded in
  SECURITY.md.

---

# Round 4 — operations: backups after a quiet spell · 2026-11-13 · `main` @ `4416704`

Trigger: GitHub auto-disabled the scheduled **Nightly backup** + **Supabase keep-alive** workflows
(`disabled_inactivity` — GitHub's rule: scheduled workflows stop after 60 days with no repository
activity). Last runs 2026-10-01, found 2026-11-13 → **~6 weeks with no backups, and nothing told
anyone.** Re-enabled + a manual backup taken the same day (`backup-13.json`, 6 projects). The review
below asks "how else could backups be silently not happening, or be useless when needed?"

## R4-1. Backups could stop silently — ✅ FIXED (watchdog recovery + loud failures + in-app backup-age chip)
- **Disabled-for-inactivity is not a failure**, so GitHub sends no email. → A local, monthly scheduled
  task (**cabinet-backup-watchdog**, Claude desktop app, 1st of the month 09:00) checks both workflows,
  re-enables any `disabled_inactivity` one (never a `disabled_manually` one), triggers a fresh backup
  when the last good one is >2 days old or failed, and reports. It restores intended state like a
  human would — it deliberately does **not** game the inactivity rule (no dummy commits; the
  well-known third-party "keepalive" action that did that has been disabled by GitHub for ToS).
  Limit: runs only when the PC + app are on (catch-up on next launch; 60-day window gives slack).
- **A green run could mean "no backup"**: missing secrets made both jobs `exit 0` ("skipping").
  → Now `exit 1` with a clear `::error::` → red run + GitHub's failure email.
- **Nobody could see backup age.** → ✅ SHIPPED 2026-11-13: the job upserts a heartbeat into
  `system_status` (key `backup`: file · projects · bytes · updated_at) after each successful upload;
  admins see a toolbar chip "Backup: N h ago" that turns red past 48 h (or when none reported) and
  amber when unreadable. Catches every cause (disabled, failing, rotated key, deleted bucket) without
  depending on the PC watchdog. Needs one `schema.sql` re-run (PHASE2_SETUP → Backup health chip).

## R4-2. Backup coverage gaps — ✅ FIXED (2 tables) · deliberate exclusion recorded
- Dumped before: `projects`, `library_items`, `allowed_emails`, `folders`. **Missing:** `profiles`
  (display names + admin flags) and `project_events` (the audit log — losing it breaks the
  "deletes stay auditable" promise). → Both added.
- **`project_revisions` deliberately NOT dumped**: 20 full snapshots per project would grow every
  daily file ~20× and the 31 rotating files toward the free 1 GB Storage quota. `projects` holds the
  latest of every drawing; revisions are convenience history.

## R4-3. An accidental wipe would be rotated over the good backups — ✅ FIXED
- If `projects` were emptied (bad bulk delete, wrong key scope), the nightly job would happily upload
  an empty dump, overwriting one good restore point per night. → The job now **refuses to upload when
  `projects` comes back empty** and fails loudly; older backup files stay untouched.

## R4-4. Backups are not off-site; uploaded part DXFs aren't backed up — ⏳ OPEN (needs a decision)
- The `backups` bucket lives **in the same Supabase project it protects**. Losing the project (e.g. a
  free project paused past its restore window, or account trouble) loses drawings AND backups together.
- The `equipment` Storage bucket (raw DXFs of uploaded parts, needed for DXF export) is not in any
  backup. Today the only off-platform copy is a per-project **Bundle** export, done by hand.
- Constraints: the repo is public (no GitHub artifacts), and the service-role key must stay only in
  Render env + Actions secrets (so a local script can't pull the private bucket). Options to decide
  with the engineer — e.g. an admin-only "Download latest backup" in the app (private, manual) that
  the monthly watchdog reminds about, or a free off-site bucket with its own credentials.

---

# Round 5 — is the drawing itself right? · 2026-12-23 · `main` @ `ab6cfb9`

Trigger: a written list of 23 defects found in an older, separate cabinet app. This repo shares none of
that code, so the list was used as a checklist and every item was tried here, on the running code, not
assumed. The theme: the three renderers (canvas · SVG/PDF · DXF) are separate copies of the same
geometry, and our tests compared **size and position only**.

## R5-1. A part turned 90°/270° was upside down in the DXF — ✅ FIXED (2026-12-23)
- **Why:** with +y down a positive angle turns clockwise (canvas, SVG, PDF); with +y up the same number
  turns counter-clockwise. The position was converted in one place (`_to_dxf`), the angle was passed
  through unchanged. 0° and 180° look the same either way, so it hid.
- **Why nobody noticed:** `test_build.py` checked that a turned part's box swaps W×H and doesn't overlap
  — true for a part that is upside down as well.
- **Fix:** `_dxf_angle` next to `_to_dxf`, used by blocks and text alike; no other sign flips.
- **Guard:** both suites follow one mark in the part's top-left corner through 0/90/180/270 against the
  SAME table (`toSvg.test.ts`, `test_build.py` 6b). Verified to fail on the old builder.
- **What it touched:** DXFs exported before this with a part or set turned 90°/270°. Re-export them.
- Vertical text ran the other way on screen/PDF than in the DXF. Which one is right was settled from the
  engineer's real sheets (all vertical text reads bottom-to-top), so the screen changed, not the DXF.

## R5-2. The same text printed in different places per output — ✅ FIXED (2026-12-23)
Found by exporting one layout three ways and measuring every text. Three separate causes:
- **PDF only, centred text half a letter too high** (13 mm on a 60 mm duct). `svg2pdf` ignores
  `dominant-baseline` and says nothing, so the browser looked right and the PDF did not. **Rule:** never
  use a `*-baseline` attribute in SVG we export; `centredBaseline()` writes the number. A test rejects it.
- **Free labels: three anchors for one `dx/dy`.** Canvas = top-left corner, SVG = baseline, DXF = centre.
  The canvas is where the engineer places it, so the other two follow (`LABEL_BASELINE_MM`, both files).
- **DXF, fitted text 1.4x too wide.** The fit formula gives an em size; a DXF height is a cap height.
  `_width_fit` converts. The fixed shop-drawing heights (duct, tag caps) were calibrated as cap heights
  and are unchanged.
- **Guard:** same numbers in `toSvg.test.ts` and `test_build.py` 6c/6d (checked: both fail on the old
  code). Measured after the fix in the running app: every text agrees within 0.01 mm, PDF vs DXF.

## R5-3. Thai tone marks collided in the PDF; one "Ω" garbled a whole text — ✅ FIXED (2026-12-23)
- **Why:** jsPDF prints one fixed shape per character. Thai needs the font's alternate shapes (its GSUB
  rules), which a browser applies by itself and jsPDF never does. The earlier Thai fix embedded the font
  and tested that Thai code points survive in the file; nobody looked at the printed word.
- **Also:** only the title block was switched to the Thai font, and any character outside Windows-1252
  makes jsPDF write the whole text in the wrong encoding.
- **Fix:** `export/pdfText.ts` applies Sarabun's own rules before the text reaches the PDF writer.
- **How it was checked:** all 3,864 letter × vowel × tone × ำ combinations against HarfBuzz (the browsers'
  engine) on the same font: identical shapes, marks within 0.03 em. A small table of real words from that
  comparison is the permanent test.
- **Accepted:** swapping the bundled font file means re-checking the shape names (a test fails if one is
  missing) and `TONE_SHIFT`.
- **Same day, same cause ("only Latin was tried"):** file names dropped every Thai letter, and the bundle
  ZIP lost a DXF when two parts shared a name → `model/filename.ts`, `partFileNames`.

## R5-4. A size nobody measured printed like a real one — ✅ FIXED (2026-12-23)
- **Why:** "+ Custom part" created a 60 × 60 mm part and saved it as `confirm: false`, i.e. confirmed. So
  even the `*` in the BOM never appeared. And `confirm` only ever reached the BOM and the sidebar: no
  drawing showed it, although "flag an unknown" is the first law of this project (CLAUDE.md §0).
- **Fix:** `model/confirm.ts` is the one rule for "not confirmed"; canvas, SVG/PDF, DXF, BOM, sidebar and
  Validation all ask it. The DXF service only sees the resulting flag. Dashed outline + one line under
  the plate, inside the drawing area: the title block is a 1:1 copy of the company template.
- **DXF dashes are real short lines, not a CAD linetype.** A linetype stretches with LTSCALE, the
  viewport and the insert scale, so the same part could look solid at 1:1 and dotted at 1:100.
- **Accepted:** custom parts saved before this carry no history. Exactly 60 × 60 is treated as "never
  typed"; any other old size stays solid because we can't know.

---

# Round 6 — does it survive real use? · 2026-12-25 · `main` @ `5355c4f`

Trigger: a real-use test of the whole app, on a copy with stand-ins for Supabase (the access rules of
`schema.sql`) and the DXF service: refresh, Undo, two tabs, slow and failing internet, two people on one
layout, wrong input. It found 45 problems; 196 green unit tests and five reviews had shown none of them.
The engineer chose the order: lost work first. The theme: every function was right on its own, and the
**order** in which people use them was never tried.

## R6-1. Undo reached the layout that was open before; Save then overwrote the wrong one — ✅ FIXED (2026-12-25)
- **Why:** one undo list for the whole session. Opening a layout was one more step in it, while the cloud
  row and version moved on. The stale-save guard can't see this: row and version were right, only the
  drawing was another one.
- **Also:** the Library was outside the list, so Undo after a custom-part change took back something else.
- **Fix:** `model/history.ts` (pure). Open, New, file, draft and History restore start a new list
  (`reset`). A step is a `LayoutDoc` = drawing + the layout's own parts, the pair that Save stores.
  `rewriteSteps` is for facts that aren't edits: the copy's name after Duplicate, an upload.
- **Rule:** what Save stores belongs in `LayoutDoc`; what changes which layout is open goes through `reset`.
- **Guard:** `history.test.ts`, `persist.test.ts` ("unsaved = what a save would store has changed").

## R6-2. Keys reached the drawing behind an open window; History opened behind Open — ✅ FIXED (2026-12-25)
- **Why:** the key handler skipped only text fields. After a click on "Open…" the focus is on a button, so
  Ctrl+A, Delete selected and deleted the whole plate, out of sight.
- **Fix:** the handler asks the page whether a window is open (`dialog[open]` since R6-19), not
  seven separate states. **Rule:** a new window uses `editor/Modal.tsx` and is covered by that.
- History is opened from the Open window and had the same z-index, but came earlier in the page. The later
  one is on top, so it now comes after it.

## R6-3. Typing a row height threw the row's parts into the next row — ✅ FIXED (2026-12-25)
- **Why:** `setRowHeight` shifts everything at or below the row's lower duct, which is right for one step.
  The field called it on every letter: 200 → 2 → 25 → 250. At 2 mm the duct sits above the parts, so the
  next step counts them as "below".
- **Fix:** `editor/NumberInput.tsx` reports a number after Enter or on leaving the field (also when the
  panel is swapped under it). `changeRowHeight` makes a correction start from the drawing before the
  first try: 20 + Enter, then 200 + Enter has the same problem in slow motion.
- **The box on the drawing** opened on mouse *down*, whose default action then takes the focus away: it
  closed in the same moment. It opens on release now. It never worked with a real mouse; only a real
  browser shows that.
- **Rule:** a field whose half-typed numbers can do damage uses `NumberInput`.
- **Guard:** `rows.test.ts` ("correcting a height", also 50 × arrow down and up again).

## R6-4. The answer of a slow save landed on another layout — ✅ FIXED (2026-12-25)
- **Why:** "which saved layout is open" was four separate states (id, version, last saver, folder). A save
  set them when its answer came, whatever was open by then. After New during a slow save the empty layout
  got the id *and* the current version of the saved one, so the next Save passed the stale-save guard.
- **Fix:** one state, `row: OpenRow | null` (id, folder, `base` version), changed only together with the
  layout itself (`openDoc`). While a cloud request runs, New, Open and ⬆ are off and the status says what
  the app is waiting for (`busyWhile`, which also can't leave the app "busy" after an exception).
- **Second net:** `opened` counts the layouts that came into the editor; an answer that belongs to an
  earlier one is ignored.
- Edits made while another layout was loading were lost without a question: `open` asks.
- **Rule:** code that continues after `await` compares with `opened`/`now` before it touches the open layout.

## R6-5. The safety copy lost work instead of keeping it — ✅ FIXED (2026-12-25)
- **Overwrote a colleague (R3's "accepted edge case"):** the draft didn't store the version it started
  from, and a save without a base was unconditional. Every refresh with unsaved work led there.
- **One slot for all tabs:** a second tab that opened a layout cleared the first tab's copy.
- **Fix, `store/draft.ts` + `useDraft.ts`:** one slot per editor, with the `OpenRow` (id, folder, base) and
  the user id. The editor holds a **Web Lock** with the slot's name, taken before the first write. A slot
  without a holder belongs to a tab that is gone, and only such a draft is offered, newest first, to one
  tab at a time. Written 2 s after a change, and at once on `pagehide` and when the editor closes
  (sign-out). It exists only while something is unsaved; the hook alone writes and clears it.
- **Fix, `saveProject`:** no update without a known base; an unknown one (old draft, version not
  readable) is a conflict and asks. A failed check of the version is an error; it used to count as
  "deleted" and stored a second copy.
- **Without Web Locks** (old browser, plain http) every slot counts as left behind: a second tab may offer
  the copy of an open one, as before.
- **Guard:** `draft.test.ts` (tabs share a storage and locks), `projectStore.test.ts` (five outcomes).

## R6-6. No answer looked like an empty parts list, so every layout was refused — ✅ FIXED (2026-12-25)
- **Why:** `listLibraryItems` gave `{}` for "no answer" and for "there are none". Open then checked the
  layout against an empty library and rejected it. Opening faster than the list arrived did the same.
- **Also:** the list was read once, at the start. A part that a colleague shared later was unknown until a
  refresh, and so was every layout with it.
- **Fix, `store/sharedParts.ts` + `useSharedParts.ts`:** the list has a state (loading, ready, failed). It is
  asked for again every 15 s while it failed, and when the page comes back online or into view. One request
  at a time; whoever waits gets the same answer.
- **Fix, `open` in `useCloudProjects.ts`:** the one way into the editor for cloud, history, file and draft.
  `knows` answers before anything is judged: a part this page doesn't know is asked for once more.
- "Unsaved" compares with the saved *layout*, not with a text made earlier, so parts that arrive later
  don't look like a change.
- **Rule:** a store function says "no answer" with `null` or an error, never with an empty list. The Open and
  History lists still do that (report no. 11, waits for a decision).
- **Guard:** `sharedParts.test.ts`, `validate.test.ts` ("what can't be opened").

## R6-7. Save took what Open refused, so one wrong number locked a layout — ✅ FIXED (2026-12-25)
- **Why:** `open` refused every layout with an `error` from `validate`, but nothing stopped those errors from
  being made or saved. "Add set" even made one with a single click: its list showed the first part, while the
  key behind it was one that never was in the app's library.
- **Decision (engineer, 2026-12-25):** a layout always opens; mistakes are shown in red and can be repaired.
  `open` refuses only what isn't a layout at all (`unreadable`).
- **Fix, `model/marks.ts`:** the one place that says what can't be drawn and what the red box looks like. All
  renderers skip exactly that (`drawable`, `ductDrawable`, `countDrawable` in `resolve.ts`) and draw the marks.
  The DXF service gets them finished in `marks` of `/export`; an older web sends none, an older service
  ignores them. The layer `MISTAKE` exists only in a drawing that has some.
- **Size of the red box:** always 40 mm, because the real one isn't known (§0). It takes no part in overlap
  checks, but a sweep, a drag and Delete work on it.
- **`validate`:** one line per missing part, not one per place; names from `model/places.ts`; mistakes first.
  The check of `label_id` is gone: nothing uses that link, and nobody could have repaired it.
- "Explode" waits while a cap of the set is missing. The cap would be lost without a trace.
- **Rule:** a new way for something to be undrawable needs a mark, a line in `validate` and a case in
  `marks.test.ts`, which sends every kind of mistake through every export and the whole model.
- **Still possible:** typing over a number field jumps back when it is empty for a moment (report no. 21).
- **Guard:** `marks.test.ts`, `bom.test.ts`, `persist.test.ts`, `service/test_build.py` 6f, `test_upload_rail.py`.

## R6-8. Deleting a shared part broke every layout with it, for everybody — ✅ FIXED (2026-12-25)
- **Why:** the old fix (R5) was one sentence in the question, without saying which layouts. One click on OK
  took the part out of every saved layout, their History and their share pages.
- **Decision (engineer, 2026-12-25):** not allowed while a saved layout uses it; the app shows where.
- **Fix, `layoutsUsing` in `libraryStore.ts`:** four searches inside the saved `layout` JSON (`contains`, no
  schema change): loose, in a set, start cap, end cap. The layouts are not downloaded. One search without an
  answer means "unknown", and then nothing is deleted.
- **`deleteLibraryItem` counts the deleted rows** (since R6-10 every change does). The part leaves the screen
  only after it is really gone.
- **Undo:** steps that still have the part on the plate get a copy of it into the layout, so the drawing is
  complete and Save stores the copy with it.
- **Still possible:** (1) History versions may use a deleted part. The question says so, and such a version
  opens with a red box and "Use instead" (R6-7). (2) A colleague has the part on the plate but has not saved
  yet: after their Save it is missing there, also with a red box. (3) Only the app checks. Somebody who
  deletes the row in the Supabase dashboard is not stopped.
- **Guard:** `libraryStore.test.ts`.

## R6-9. "No answer" looked like "there is nothing" in six more places — ✅ FIXED (2026-12-25)
- **Why:** the cause of R6-6 again. A read that failed gave `null` or `[]`, the same as an honest "none", so the
  app said something false and offered the wrong next step: not on the access list (and the editor closed), no
  saved layouts, no versions, no share link (so "Create link" replaced the real one), link revoked.
- **Rule, now in the types:** a read answers `null` for "no answer"; where "there is none" is possible too, it is
  `Answer<T>` = `{ value } | null`. The compiler then asks every caller what to show.
- **`auth/session.ts`** decides who may work here, as one pure function: without an answer nobody knows more than
  before, so an open editor stays open. Only the server's "no profile" is "not on the access list", and only a real
  sign-out is one: the first event of the library says "nobody" without internet too.
- **`lib/NoAnswer.tsx`:** the only message for this, and the only place that keeps trying (every 15 s, and when the
  internet or the tab comes back). "The app keeps trying" is true because the message itself does it.
- **`lib/inOrder.ts`:** an older answer never replaces a newer one.
- **`shareProject`** writes only where `share_token` is empty and otherwise answers with the link that is there.
- **Working without the server** is the local mode that existed already. It ends by itself when the server answers.
  If the server then says that the sign-in is over, the drawing is in the safety copy (R6-5).
- **Still possible:** renewing an old sign-in is tried for up to 25 s by the library, so "Try now" can take that long.
- **Guard:** `session.test.ts`, `inOrder.test.ts`, `projectStore.test.ts` ("no answer is not 'there is none'"). The
  store tests share one small database, `store/testDb.ts`, that refuses and fails like the real one.

## R6-10. A change that the access rules refused looked stored — ✅ FIXED (2026-12-25)
- **Why:** for the server a refused UPDATE or DELETE is no error. It just touches no row. The app only looked at
  the error, so it showed and logged changes that never happened: a member's edit of a shared part, a deleted
  layout or folder of a colleague. "Rail offset" on the right went into the layout's own copy of the part, which
  Save drops for shared parts.
- **Decision (engineer, 2026-12-25):** only admins change shared parts, as the database rules already say. For
  everybody else the fields are locked, with the reason.
- **Rule, `store/changed.ts`:** every change asks for the rows it touched (`.select()`) and counts them. Zero is
  "not done". The activity log gets "deleted" after the delete, not before.
- **The app also asks first who may do it** (`mayDelete`, `isAdmin`). That is for the reason on the screen; the
  database rules stay the real protection. Change both together.
- **`library = { ...parts, ...sharedLib }`:** a shared part always comes from the catalog, because Save never
  stores a layout's copy of it. So the screen shows what will be there after a refresh.
- **`editor/useTyped.ts`:** text fields that write for everyone send one request at the end, not one for each
  letter: with several on their way, an older one could win. The fields have the part as `key`, so text that is
  still being typed when you click another part goes to the part it was typed for.
- **Still possible:** a part from a file that you change while working without the server (R6-9) shows the shared
  data again when the server answers, if it is a shared part.
- **Guard:** `libraryStore.test.ts`, `projectStore.test.ts` ("a change counts only when the server really made it").

## R6-11. "No issues — model is clean" was said about things nobody checked — ✅ FIXED (2026-12-25)
- **Why:** `validate` looked at single elements only when it checked the plate edge and the distance to ducts, and a
  distance of exactly 0 mm fell between "overlaps" and "too tight". A tag was never compared with the others, so
  the parts list could say "B101-B112, 24 pieces" without a warning.
- **Now:** plate edge = elements, sets, ducts. Distance to ducts = elements (own value) and sets (the layout's
  default), from touching up to the needed distance. Tags = `repeatedTags` in `model/tags.ts`.
- **Which tags may repeat (my reading of the shop's tag list, not confirmed yet):** a tag with letters and a number at
  the end (RL1, B101, PLC01) stands for one part. A name (PE, SPD, MCP 2P) and a terminal number alone (1-16, counted
  per strip) may repeat, and so may the text of a label plate. A warning that is always there would teach people
  to ignore the list.
- **`ROUNDING_MM` (0.005) in `geometry.ts`:** for the computer 6.6 - 3.6 is less than 3. Without it parts that
  touch or keep exactly the distance would get a warning.
- **Still not checked:** a tag with a letter at the end (K1A) that is used twice.
- **Guard:** `tags.test.ts`, `overlap.test.ts`, `validate.test.ts`.

## R6-12. Excel changed the parts list when it opened the CSV — ✅ FIXED (2026-12-25)
- **Why:** a CSV can't say what a cell is, so Excel guesses. Tested with the real Excel (version 16): `1-12` → 01-Dec,
  `SEP-2` → Sep-02, `00123` → 123, `6E10` → 6.00E+10. A wrong model number in an order is the expensive kind of mistake.
  Without the UTF-8 mark at the start Thai text was unreadable too.
- **Decision:** a real Excel file, `model/xlsx.ts` (six small files in a ZIP, no new package: `jszip` was there for the
  bundle). Every cell says if it is text or a number. Not chosen: tricks inside the CSV such as `="1-12"`. They need a list
  of everything that Excel might change, and other programs show the trick.
- **The CSV keeps the plain values** for other programs and got the UTF-8 mark. Opened in Excel it still turns 1-12
  into a date; the button's tooltip says so.
- **`model/xml.ts`:** one `esc` for the SVG, the sheets and Excel. It also drops control characters (a text pasted from
  Word can bring them): one of them made the SVG unreadable and stopped the PNG.
- **Guard:** `xlsx.test.ts`. The file was opened with Excel 16 once by hand: all texts as typed, no repair message.

## R6-13. Messages that outlived what they were about — ✅ FIXED (2026-12-25)
- **"● unsaved" means: the team doesn't have it.** ⬇ counted as a save, from the time before the cloud. So after a
  download New didn't ask, and there was no safety copy either. Now ⬇ is a save only without a cloud (`cloudEnabled`),
  also not in "Work without the server": the team doesn't have it then either.
- **`openNew` clears the message** like every other way to open a layout (`busyWhile` does it there).
- **The question before saving over a colleague** told people that their colleague's changes are lost. Every save
  writes a copy to the history (`writeRevision`), so they can be restored. Only a copy that couldn't be written
  (best effort, no message) is missing there.
- **Guard:** none in the project, these are screens. The real-use test has them (18a-18d).

## R6-14. The scale on the PDF was rounded — ✅ FIXED (2026-12-25)
- **Why:** the drawing is fitted to the paper, so the scale is whatever comes out (1:6.16 on A3 for a tall plate). The
  sheet printed it as a whole number, up to 5 % off on A4.
- **Decision (engineer, 2026-12-25):** same size, and the SCALE cell says NOT TO SCALE. Nobody should measure on the PDF,
  the DXF is for that. Not chosen: a standard scale (smaller drawing), or "1:6.16".
- The A3 sheet in the DXF has a standard scale and stays as it was, so the two sheets differ on purpose.
- **Guard:** `page.test.ts` ("the scale on the sheet"), also for the size.

## R6-15. Part tags on paper were too small to read — ✅ FIXED (2026-12-25)
- **Why:** a tag is 3.5 mm of the cabinet (terminals 2.5 mm). In the editor and in CAD you zoom in. A tall plate on A3 is
  drawn at about 1:6, so the tag came out 0.4 mm high and a terminal number 0.2 mm.
- **Decision (engineer, 2026-12-25):** readable on paper, and easy to take back. The first try had 1.3 mm; after seeing it:
  **"just about 0.8 mm"** (`TAG_MM`). The as-built A3 sheets have 0.9-1.1 mm for devices and 0.55 mm for relays.
- **To go back to the tags of the editor:** in `page.ts` take `renderPlateBody(model, library)` alone and delete
  `render/paperTags.ts`. Nothing else depends on it.
- **How a tag finds its place:** flat, or upright where that makes it clearly larger (a narrow part). Below 0.5 mm it may
  leave the free space above its part. Then it goes over the edge of the duct, or under another part on the part itself,
  with a white ground.
- **A strip shows its first and last number.** 5 mm of a terminal are 0.8 mm on A3, no number of that size fits. Only four
  or more that count 1, 2, 3, 4 are shortened; L1 L2 L3, steps of 2, pairs and names (L, N, PE) show every tag.
- **An exception to "the renderers must agree":** editor, SVG, shared page and DXF keep the small flat tags, also the
  DXF's A3 sheet (about 0.35 mm at 1:10). They all have zoom, and 10 mm tags were taken out of them in July 2026.
- **Not solved:** two parts that lie on each other also have their tags on each other (the app marks both red). A very
  long name on a narrow part stays small. In the PDF you can't search for a number in the middle of a strip.
- **Guard:** `paperTags.test.ts`: sizes on A3 and A4, no tag over a part or another tag, strips, tight rows, and that the
  editor's tags didn't change.

## R6-16. Every letter in a field was an edit of the drawing — ✅ FIXED (2026-12-25)
- **Why:** the fields wrote straight into the model. An empty number field is no number, so the old one came back and
  the next digits landed behind it (7150). Every letter was an Undo step, and the history holds 100. With 500 parts every
  letter also meant a new drawing and all checks, about 0.5 s.
- **Fix:** `TextInput` / `NumberInput` everywhere (they existed since R6-3, for the row heights): a value counts on Enter
  or on leaving the field. `commitStep(…, again)` joins the steps of a held key.
- **What this kind of field can break, and what is done about it:** (1) the panel shows another part before the field has
  finished: every part's fields have its id as `key`, so a field finishes for the part it was made for, and it changes the
  drawing as it is then, not as it was (`set` takes a function). (2) Leaving the page or saving while you type:
  `finishTyping` lets the field count first.
- **Guard:** `history.test.ts`, `numberRule.test.ts`; the behaviour on the screen is in the real-use test (21a-25e).

## R6-17. A new part, a gap or a plate size left the work half done — ✅ FIXED (2026-12-25)
- **New parts** all went to one fixed point. `model/spot.ts` finds the next free place. In a row it is behind the selected
  part or the last one of its kind, on its rail line, with the gap and the duct clearance of the layout.
- **"Gap before"** was only read by Pack, and `reflow.ts`, written for it in Phase 1, was never connected. It is
  replaced by `model/gap.ts`: the field shows the measured distance, not the stored one (after a drag the stored one is
  wrong), and changing it shifts the part and what is right of it, up to the next vertical duct. **Decision (engineer):
  the parts move at once.** Guard: other rows, parts on the left, locked parts and pairs are in `gap.test.ts`.
- **Plate size:** the ducts stayed at the old edge. **Decision (engineer): ask each time** (`PlateModal`), only when a
  duct touches the edge that moves. `model/plate.ts` moves ducts, never parts.
- **To check when the rule for "same row" changes:** `gap.ts`, `insert.ts` and "Select row" share it (`selectRow`: rail
  lines at most 60 mm apart).

## R6-18. Keys, refresh and sign-out behaved like a page, not like an editor — ✅ FIXED (2026-12-25)
- **Ctrl+S** went to the browser. Now `App.tsx` always takes it, also in a field and behind a window. The field counts first
  (`finishTyping(true)`: the cursor goes back into it, else the next Backspace would delete the selected part). Then the
  save runs from a ref, because this render doesn't know the text yet. Without a change nothing is stored: people press
  Ctrl+S out of habit, and the history holds 20 versions.
- **Dead keys:** every `input` and `select` swallowed them, a tick box too. `belongsToField` lets through what the field
  doesn't need.
- **A deleted layout** was stored again as a new row by `saveProject` itself. It answers `{ deleted }` now, the app asks,
  and the new row goes into the folder of the old one.
- **Refresh:** `store/lastOpen.ts` keeps the id of the open layout in `sessionStorage` (one tab). **What could go wrong:** a
  layout that stops the app would come back after every refresh, and nobody could get out of that. So it comes back only
  when the page before was still running when it closed. A draft comes first, and somebody else starts empty.
- **Guard:** `lastOpen.test.ts`, `projectStore.test.ts`; on the screen 26a-29a, 36a-36c, 48a of the real-use test.

## R6-19. Eight windows, each made by hand, none of them closed to the keyboard — ✅ FIXED (2026-12-25)
- **Why:** every window was a `div` with its own Escape listener. The Open window had none. Nothing kept Tab inside, so
  with the keyboard you worked on the page behind it without seeing it.
- **Fix:** `editor/Modal.tsx`, the only window there is now, on the browser's `<dialog>`: focus inside, Escape for the one on
  top, focus back afterwards. No own code for any of that. `data-focus` marks where to start (not on a phone: the
  keyboard would cover the window).
- **Where it could go wrong:** the browser may close a dialog without asking (Escape twice in a row), and then the state in
  React would still say "open". So its `close` event counts too, but only while the window is still in the page.
- **A click beside** closes only windows where nothing is typed (Open, Share), and only when the press began beside it:
  marking a text with the mouse may end outside.
- **Search:** `lib/finds.ts` ignores dashes, spaces and capitals. While somebody searches, all folders are open.
- **Rule:** a new window is a `Modal`; a button that shows only a symbol gets an `aria-label`.
- **Guard:** `finds.test.ts`; on the screen 27a-27d, 31a, 31b, 38a, 38b of the real-use test.

## R6-20. Messages were written for programmers, and half of a long one was cut off — ✅ FIXED (2026-12-25)
- **Why:** every `catch` showed `error.message`, whatever threw it: the browser, the database client, ezdxf.
- **Fix:** `lib/why.ts` is the only place that turns an error into a sentence. Texts written for people are thrown as
  `Plain`; four known reasons have a sentence of their own; all others keep their words behind "show the admin this".
- **The DXF service** shows its `detail` to people, so `app.py` holds no path and no exception text there; those go to the
  log. `refusal` in `dxfClient.ts` never shows the web page of a host in front of it.
- **"Missing" was a guess:** `store.path` took every answer but 200 for "not there", so one bad minute of the storage told
  people to upload good parts again. `StoreUnavailable` is a case of its own now.
- **A file that can't be used was stored first and read later.** It is read first now. A part that can't be stored for
  good is refused, too: the local copy on the free host is gone after the next restart.
- **Where the message stands:** over the drawing, right under the top bar, so nothing jumps. A ✓ and a message about an
  edit (`edit: true`) go with the next change; one about the server stays until it is closed.
- **Rule:** `setStatus` with a sentence for people, or `why(e)`. Never `e.message`.
- **Guard:** `why.test.ts`, `dxfClient.test.ts`, `service/test_upload.py`; on the screen 30a-30e, 31c, 31d, 45a.

## R6-21. Long names ran over the lines of the title block — ✅ FIXED (2026-12-25)
- **Why:** `sheetSpec` and `_sheet_chrome` centred every text in its cell and never asked how wide it is.
- **Fix:** `fitCell` (`model/sheet.ts`) and `_fit_cell` (`dxf_build.py`) split a text where its cell has room for two lines,
  then make it smaller. The width is an estimate, 5 to 25 % above Arial, Sarabun, Tahoma and Leelawadee UI, so the real
  letters always need less. The PDF of the test copy was measured: no text crosses a line.
- **Why not cut it with "…":** a drawing that hides half a client name says something wrong (CLAUDE.md §2). A name nobody
  can read is flagged instead (`TITLE_SMALL`, under 0.8 mm on A3).
- **Guard:** `model/fitCell.cases.json` is read by `sheet.test.ts` and by `service/test_build.py`: both must give the same
  lines and heights.

## R6-22. A part drawn in inches had no way in, and of several files only the first was taken — ✅ FIXED (2026-12-25)
- **Units:** `$INSUNITS` is only a hint. AutoCAD's own start drawing says inches, and people draw mm in it. So the service
  measures and says what the header says; the engineer picks the size that is right (`UploadModal`); nothing is chosen for
  them when the header says another unit than mm. With no unit at all, mm is chosen and a line asks to check it.
- **Converting:** the file is sent a second time with `to_mm`. `_in_mm` puts the whole drawing into a block and inserts it
  that many times as big, about 0,0, so the rail line stays right. Scaling each thing by itself would drop the kinds
  that ezdxf can't scale. What the store keeps is a normal DXF in mm: export, bundle and the shared library need to know
  nothing about units. The first copy stays in the store unused, as after every Cancel.
- **A new web with the old service** (they are deployed on their own) can't store a wrong size: `uploadDxf` refuses an
  answer that isn't in mm.
- **Several files:** `Upload` (`editor/partFiles.ts`) is a queue, and `next` / `queue` / `stop` are its only changes. Files
  that are dropped while one is being sent wait behind it; before, the name of one part could meet the size of the other. `Refused` = this file is the problem, the next one may be
  fine; every other error stops the queue with one message that names all files.
- **Windows:** `Modal` has three zones, and only the middle scrolls. New windows pass `actions` and `problem`.
- **Guard:** `test_upload.py` (inches to mm to export), `partFiles.test.ts`; on the screen 34a-34c, 35a-35c.

## R6-23. Letters, masks and colours inside part drawings — ✅ FIXED (2026-12-25)
- **What was wrong (50, 52; found while fixing 41):** the service drew the picture of a part on the dark ground of a CAD
  screen. There letters in colour 7 are *white areas*, and `embedSvg` kept every white area white, because it took them for
  masks. The real masks have the colour of the ground, and those became black. In the DXF, ezdxf's `Importer` passes over the kinds
  it doesn't know without a word (WIPEOUT, MLINE, MULTILEADER, tables), and an RGB colour wins over colour 7.
- **Fix:** `dxf_upload` draws on white (`BackgroundPolicy.WHITE`), so black, white and mask are what they are on paper.
  `embedSvg` reads the ground from the picture: what has its colour is a mask. In the pictures from before, white can be a
  letter or a cover and nobody can tell, so it is white with a thin black outline: readable, and never a black area.
  `dxf_build._Importer` takes masks over, and what is made of other things as its lines; `_mono` drops RGB colours,
  except on white areas.
- **The service and the web are deployed on their own:** every pair of old and new works (a white ground was always allowed).
- **Known, left:** solids and regions (ACIS), pictures and tolerances still don't come along. ezdxf can't draw most of them either, so
  they are missing in the upload window too, where the engineer sees it. A colour code inside an MTEXT stays coloured in
  the DXF. A mask inside a block was not tried in GstarCAD; the mask under a label plate, made in the same way, is in use.
- **Guard:** `embedSvg.test.ts`; `test_upload.py` (picture, colours, and the list of what must arrive in the DXF).

## R6-24. The drawing in the editor — ✅ FIXED (2026-12-25)
- **What was wrong (41, 47, 49, 51):** the canvas turned the picture of a part into Fabric objects again for every place
  and after every change, in the colours of a CAD screen. So parts were black boxes, and with a real drawing (107 kB, 2,000
  lines) one arrow key stopped the editor for 2 seconds. Tags, labels and set pieces were things of their own that only
  followed when the drawing was made new after the drag.
- **Fix:** `editor/partPicture.ts`. The browser draws each part once per zoom step, from the same black-on-white picture as in
  the exports (`embedSvg.partSvg`), and every place shows that. `PartBox` is the part's box with the picture in it, so they
  can't come apart. New pictures get 12 ms in a frame; until then the old one is stretched. The picture is multiplied onto
  the box: its white must not hide the red or orange of a warning.
- **Dragging:** each thing on the canvas says what it belongs to (`Role.of`) and where it was drawn (`home`); `follow`
  moves all of it. Something new that belongs to a part only needs `of`.
- **The note at the mouse** is `model/hint.ts`. A tap with a finger shows it too (R6-25).
- **Different from the exports on purpose:** the outline of a part is never thinner than 0.8 px on the screen, and a text
  under 4 px is left out.
- **Measured** with that drawing: arrow key 0-20 ms, 500 such parts open in half a second.
- **Guard:** `hint.test.ts`, `zoom.test.ts`, `embedSvg.test.ts`; on the screen 41a-41d (editor and exported SVG compared point
  by point), 47a, 47b, 49a-49d.

## R6-25. Smaller windows, tablet and phone — ✅ FIXED (2026-12-25)
- **What was wrong (37, 42, 43, and new 53):** three fixed columns left 0 px for the drawing on a phone. The top bar was one
  row that wrapped, so its height depended on the messages in it, and the view was fitted only once, at the start. Panning
  read `clientX` of a TouchEvent, which has none: the view became NaN and the drawing was gone (53).
- **Fix, top bar:** two rows with a fixed height (`.bar`, `.toolbar`). What gives way first: size and "saved by", then the text
  of a message (its full text is in the notice below). `Menu.tsx` shows its buttons in the bar or, below a width, as a list;
  the widths (File 1400, Export 1240, More 900) are measured with everything in the bar at once. **A new button in the bar
  needs a new measurement**, at these widths, as admin, with a mistake and something unsaved.
- **Fix, view:** `fitted` in FabricStage: true after Fit, a new layout or a new plate size, false after the user's own zoom or pan.
  While it is true, every change of the window fits again.
- **Fix, small screens (under 900 px):** Parts and Details lie over the drawing, which keeps its size. The canvas is never 0 px.
- **Fix, fingers:** Fabric listens to pointer events now (`enablePointerEvents`), so a finger is told like a mouse. A finger on
  something that isn't selected pushes the view; a tap (under 8 px) selects. `fingers.ts` takes over when a second finger comes:
  what the first one began is put back, and the canvas doesn't hear of the second. The same when the system takes the finger
  away (`pointercancel`, which Fabric doesn't know).
- **Fix, sizes for a finger:** every field has letters of 16 px (an iPhone zooms the page into a smaller one) and every button is 36 px
  high. The rule for the fields has `!important`: without it the rules of the single fields won, and it counted nearly nowhere.
  The last full run of the test found that.
- **Not possible with a finger:** selecting several parts one by one (there is "Select row"), and dragging a part out of the
  library (a tap adds it).
- **Guard:** `fingers.test.ts`; on the screen 37a-37h, 42a-42c, 43a of the real-use test, with touches as the browser sends them.
  **Not tested on a real phone.**

## R6-26. Light texts, "Sign out", the name of the tab — ✅ FIXED (2026-12-25)
- **What was wrong (39, 40, 44):** four greys for quiet texts, the lightest 1.9 : 1 on white. "Sign out" got its white letters from the
  rule for the blue buttons beside it. Title and icon of the tab were those of the Vite template.
- **Fix:** one grey for all quiet texts, `#5b6470` (5.2 : 1 or better on every ground in the app). Blue letters on a blue tint
  are `#235fd1`. `lib/tabTitle.ts` names the tab; after signing out it names no layout.
- **Guard:** a script of the real-use test measures every text on 30 screens (4.5 : 1, disabled things don't count). A new
  light grey has to pass that.

## R6-27. The access list was read only at the first sign-in — ✅ FIXED (2026-12-25), needs one schema re-run
- **What was wrong (46):** the profile, which is what gives access, was made by a trigger on `auth.users` only, so only if the
  email was on `allowed_emails` at that moment. Later the page said "ask the admin to add it, then sign in again", and
  that never helped.
- **Fix:** a second trigger, on `allowed_emails`, for a new or corrected email. At the end of it one `insert` for everybody who is locked
  out already. "Check again" on the page; without an answer it says that, not "not on the list" (`session.ts`).
- **Found with it (54):** the rule for the own profile was about the row, not about its columns. Now `display_name` is the only
  column that a colleague may write. The setup guide says how to look who is an admin.
- **Also:** no `grant` was in the file. Older Supabase projects give every right on a new table to everybody, newer ones give none,
  and there the app got only "permission denied". Row level security was and is what protects the rows.
- **Guard:** `supabase/test_schema.sql` (CI job `database`, for both kinds of project): 25 rules, the file run twice.
  The schema before this fix fails six of them. `t.visible()` reads **all** tables as a stranger and as a visitor, so a new
  table without rules fails too.
- **Not tested:** the real project. PostgREST, the sign-in service and Storage are not part of the test.
- **Decided by the engineer (2026-12-25):** taking an email off the list locks its owner out → R6-30.
- **Accepted (team trust, see SECURITY.md):** a member may change every column of a layout, also `owner`.

## R6-28. A list longer than 1,000 rows was cut off without a word — ✅ FIXED (2026-12-25)
- **What was wrong (55):** PostgREST gives at most 1,000 rows in one answer (`db-max-rows`, Supabase's default) with a plain 200. The
  backup, the shared parts, the layouts and the folders took the first answer for all of it. In the backup that is the worst
  case, a green run without a part of the data. `project_events` gets a row with every save, so it would have been first.
  On 2026-12-25 the live project had 6 layouts and 15 events: nothing was lost.
- **Fix, backup:** `fetch` asks in pages of 200, each behind the last key of the one before, until nothing is left. That needs no
  count, and rows that are added or deleted meanwhile don't move the others.
- **Fix, app:** `store/allRows.ts` asks for the count too and goes on until it has them all. One page without an answer = no answer.
  **A new list that can grow has to use it**, with an order that has no ties.
- **Also:** the backup tries again for two minutes (`--retry`), and says "HTTP 000" when there is no connection. It ended with
  "exit code 6" on 2026-12-23, after one failed lookup of the address.
- **Guard:** `supabase/test_backup.sh` in the CI job `database`: the script out of `backup.yml` itself, a real PostgREST with the same limit,
  more than 1,000 rows in five tables, emails with `+`, `&` and quotes, a server that isn't up yet, and an empty project (refused, R4-3).
  The old script fails it. `allRows.test.ts` for the app.
- **Not tested:** the upload to Storage (as before, the first scheduled run shows it). A restore has never been tried.

## R6-29. The Supabase project was gone for six days in spite of the keep-alive — ⏳ LESS LIKELY NOW (2026-12-25)
- **What happened:** from 2026-12-07 (between 01:19 and 19:46 UTC) to 12-13 its address could not be found. Backup and keep-alive were red every time,
  the app could not open or save anything. Then it was back, and somebody started the backup by hand. That is what a pause
  looks like; whether it was one, only Supabase's emails to the owner say.
- **Why the keep-alive didn't help:** one request every 3 days. Supabase asks for "a few user requests to the database each day".
  The nightly backup made about nine every day in that week, with the service key. That wasn't enough either, or doesn't count.
- **Now:** five requests a day with the anon key, and the red run says what to do. **Not proven to be enough**: the rule isn't public.
- **What really prevents it:** people who use the app every day, the email a week before the pause (open the dashboard then), or a paid plan.

## R6-30. Taking an email off the access list locked nobody out — ✅ FIXED (2026-12-25), needs one schema re-run
- **What was wrong:** `is_member()` asked only for a profile, and a profile stays: layouts and the log point to it, so Supabase can't
  even delete the user. The rules for "your own" (delete a layout or a folder, change the profile) didn't ask that either. The DXF
  service took every valid token. L1 of SECURITY_HARDENING said "at most 1 h", but a sign-in renews itself for as long as its owner likes.
- **Fix, database:** `is_member()` = has a profile **and** the email they sign in with (`auth.users`, not the copy in the profile) is on the
  list now. Every rule asks it. For 1,000 rows that takes 38 ms, it was 20.
- **Nobody is surprised:** the first run puts admins who aren't on the list on it, once, or a project could lose its only admin.
  Everybody else who isn't on it is out from then on. The file ends with a table: who can get in.
- **Fix, app:** who may not see something gets an empty answer, no error. So before it says "deleted" or "none" the app asks who is
  there (`auth.retry()`), and the page "isn't on the access list any more" comes. **A new message of that kind has to ask too.**
  Unsaved work stays in the browser and is offered after "Check again".
- **Fix, DXF service:** `auth.py` asks `is_member` with the person's own token, a "yes" counts for a minute. Without a clear answer the token
  alone had to do, or one hiccup would stop DXF for the whole team (since R6-48: a "yes" of the last day). `/health` says `"access_list": false` then.
- **Not locked out by it:** share links, they are for everybody who has one (Share → Revoke link), and files that were downloaded.
- **Guard:** `test_schema.sql` (31 rules now, the file before this fix fails three), `test_auth.py`, `session.test.ts`, `dxfClient.test.ts`. Once, by
  hand: updates from all ten older versions of the file, `auth.py` with a real PostgREST, the app in a browser.
- **Not tested:** the real project.

## R6-31. Supabase switches off the keys that the whole app uses, in early 2027 — ⏳ OPEN, only the engineer can do it
- **What happens:** the keys `anon` and `service_role` are replaced by a publishable and a secret one. Supabase's docs say "deprecating in
  early 2027", the [announcement](https://github.com/orgs/supabase/discussions/29260) says that the old ones are deleted then, "or your
  app will break". There is no exact day. Without them nobody can sign in, open or save, uploaded parts are missing in the DXF,
  and there is no backup.
- **Looked up on 2026-12-25:** the live page has an old `anon` key in it.
- **What to do:** put the new values in place of the old ones, the names stay: docs/PHASE2_SETUP.md, "New Supabase keys". Both kinds work side
  by side, so it can be done at any time and in any order.
- **Code:** nothing to change, as far as their docs say. A new key isn't a token, but it may stand in `Authorization` when it is the same
  as in `apikey`, and `store.py` and `backup.yml` send it like that; `auth.py` sends the person's own token there. **Not tried.**

## R6-32. Room for the cabinet around a panel: what could go wrong — ✅ BUILT (2026-12-30), needs one schema re-run
One optional key in a layout, `cabinet.drawing`: the numbers of one row of the new table `cabinets`. Its pictures stay in the table.
- **Pictures fill the free storage.** They can be over 1 MB for one cabinet. In every layout, its 20 old versions and 31 backup files that would
  be more than the 1 GB there is. So a row never changes and is never deleted (the database refuses it, for admins too), a layout points to it by its
  id, and the backup saves each picture file once, `backups/cabinets/<id>.json`. **To restore, both are needed:** `backup-NN.json` and that folder.
- **A cabinet is edited and old layouts change.** They can't: an edit is a new row that hides the old one, and the numbers are in the layout.
- **A link shows more than the team wants.** `shared_project` takes the cabinet out before it answers, with the parts that only the cabinet uses.
  `projects.share_view` is `panel` for every link until somebody chooses otherwise. **A new key of the cabinet that names a part has to call
  it `lib_key`**, then the function finds it.
- **A file from another team.** Its cabinet isn't in this database: the first save stores it there, hidden from the list. If that fails the work is
  saved anyway, and the app says that the pictures are missing.
- **The app is live before `schema.sql` was run.** Layouts save as before, and the backup warns instead of failing.
- **Pictures are not in the safety copy of the browser** (5 MB for everything). After a reload the app asks for the file again when they are nowhere else.
- **Something else than lines in a picture.** `readPictures` lets through path data only. Everything that draws a cabinet has to use it.
- **Guard:** `cabinet.test.ts`, `cabinetStore.test.ts`, `test_build.py` (same DXF with a cabinet), `test_schema.sql`, `test_backup.sh` (two nights, a full
  storage, no tables yet), `test_update.sh` (the new `schema.sql` over every older version). By hand: every export of the version before against this one, and layouts made by all seven releases.
- **Not tested:** the real project. The upload to Storage has a stand-in in the test.

## R6-33. Reading a cabinet drawing: what could go wrong — ✅ BUILT (2026-12-30)
`POST /cabinet` gives the lines, texts and dimensions of a DXF as they are. `cabinetFinder.ts` in the web finds the views, the body, the panel and
the nuts in them. Finding is not done in the service, because it is guesswork that a person has to see and correct, and because rules like that
need many small tests.
- **A wrong size goes into the list.** Every maker draws differently, so all of it is a proposal, and a person checks each size (next step). What isn't
  found stays empty: no panel without the same nut in all four corners, no scale when it would make a cabinet of 40 metres or of 5 cm.
- **A line of a note, the logo or the frame of the sheet counts as cabinet.** Lines that stick out further than any roof are dropped, all views have the
  same height, and front, second door and inside have the same width: the view with nothing in the way decides. The maker's own dimension counts more
  than any line, and the size is the number in it, also when it was typed over a line of another length. The pictures stay as they are drawn.
- **Something is missing and nobody knows.** `unread` counts what could not be read (a missing block, a 3D body, things of other programs). People have
  to be told. Left out on purpose: fills, lines to a note, hidden layers.
- **The service runs out of memory.** Reading takes about 12 times the size of the file, and there are 512 MB. So: 20 MB at most, one drawing at a time
  (the next one waits on the disk), 100,000 things at most. A drawing of 6.5 MB takes 2 to 3 seconds here, on the free server maybe 20.
  `/health` and the parts still answer meanwhile.
- **A file made to do harm.** Blocks inside blocks without end stop at 100,000 things. The lines leave the service as path data with M, L, Z and A only, and
  `readPictures` checks them again before they are stored. Texts are plain text. Only people on the access list get in.
- **The browser freezes** on a door that is filled with thousands of thin lines, as they come out of a PDF. Each edge looks for its partner only where
  it has to be, and a test with 4,000 such lines watches that.
- **Guard:** `test_cabinet.py` writes an invented cabinet as DXF and compares the answer with `cabinetDrawing.example.json`; `cabinetFinder.test.ts` finds the
  cabinet in the same file. So neither side can change alone. By hand: 28 real drawings (not in the repo) against sizes that were measured another way.
- **Not tested:** the real server, and drawings of other makers. A cabinet whose side is as wide as its front needs titles.

## R6-34. Adding cabinets and checking them: what could go wrong — ✅ BUILT (2026-12-30)
**Cabinets…** in the top bar (`CabinetsModal`, only for admins): the list, the files on their way into it (`AddCabinetsModal`), and one window that
checks a new cabinet and edits an old one (`CheckCabinetModal`). What a person shows by hand goes into the same `findCabinet(drawing, marks)` as
the drawing itself. So there is one way only from a drawing to a cabinet, by hand or not, and all of it is tested without a browser.
- **A wrong cabinet goes into the list because nobody looked.** Nothing can be saved from the table of files. The window says what is missing, one
  thing after the other, and "Save cabinet" stays locked until then; it also refuses a panel that is bigger than the cabinet or partly outside of it,
  and a size in the list that is far from the drawing. After saving, the next file opens by itself, with its button at the same place: a double
  click would have saved that one too. So the button waits 0.7 seconds.
- **A click takes the wrong thing.** The outline under the mouse is shown before the click, a click that means nothing says why, and every step can be
  undone. The edges of the cabinet itself never count as edges of its panel: a finger reaches 18 px, and on a phone that is from the one to the other.
- **Two cabinets with one name.** The list is asked right before saving. With a name that is there already, the button says "Replace EX-06". The database
  doesn't watch it, so two admins in the same second could still add two; one of them can be deleted.
- **The answer to a save gets lost.** The browser makes the id. It looks if the cabinet is there, and a second try with the same id adds nothing.
- **Editing breaks a layout.** A row never changes (R6-32): the edited cabinet is a new row that `replaces` the old one, and deleting only hides. Editing
  works with the stored pictures, without the DXF. Saved again without a change, all sizes and lines are the same; a test watches that.
- **Work in these windows is lost.** Marks and texts stay with their file when somebody goes back, and closing asks first. The browser closes a window
  at the second Escape without asking the app, and so does the Back key of a phone. `Modal.tsx` now takes Escape itself, and a window that is still
  needed opens again. This is for every window of the app. In a search field the first Escape still only clears the text.
- **The top bar is too full** with one more button. The project name gives way before anything overlaps, and for admins the "More" list starts at
  1020 px (1000 was too narrow by a few pixels as soon as the backup was ten hours old). Measured at every 10 px from 900 to 1700, with a mistake, unsaved changes, a long user name, and the DXF service on and off.
- **A big drawing makes the window slow.** Each drawing is worked out once for the table. One with 22,000 lines takes 0.2 seconds after a change, and the
  outline under the mouse follows without a pause.
- **Somebody who may not.** Members don't see the button, but the database decides: replacing and hiding are for admins. Members may add a row, because
  a layout file can bring its cabinet along (R6-32).
- **Without the cloud there is no list.** A second one in the browser would be one more place where a cabinet can be old.
- **Guard:** unit tests of `cabinetMarks`, `cabinetEntry`, `cabinetList` and `cabinetStore`, with invented drawings. By hand: 22 runs through the windows in a
  browser with a stand-in database, four of them with fingers, and 28 real drawings (not in the repo).
- **Not tested:** the real server with many files in a row, the real database, a real phone.

## R6-35. A cabinet for a project: what could go wrong — ✅ BUILT (2026-12-30)
The rules are in `cabinetPanel.ts`. The two windows (`NewProjectModal`, `ChooseCabinetModal`) are the list of cabinets with other buttons, so there is one
list only. The layout gets the numbers of the cabinet under `cabinet.drawing` (R6-32).
- **Choosing a cabinet changes the work.** It changes this one key. The panel gets another size only when a person says so; then the app asks about the
  ducts as it does for a typed size, and all of it is one step of Undo. Nothing on the panel moves.
- **The nuts are in the wrong place.** They belong to the cabinet, not to the panel. The panel is always in the middle of the place where the cabinet has
  its own one, so with another size the nuts stay where they are in the cabinet, also beside a panel that is too small for them. Somebody who mounts
  a panel out of the middle can't say so yet.
- **Dashes mean two things.** Long ones are a size that nobody confirmed. Nuts have thin, short ones that look the same at every zoom, with a key above the
  drawing, and the note under the panel says LONG DASHES as soon as there are nuts. The exports have no nuts, so there the note is as before.
- **A nut can't be clicked** and never gets in the way of the part under it: it is in front of the parts only so that people see what is on it.
- **"Too big" is wrong or gets in the way.** It compares with the panel that the cabinet is made for, not with the outside, in whole mm: a drawing out of a
  PDF says 700.1. It is a warning. Nobody is stopped.
- **A new project gets lost.** With a name or a cabinet it counts as unsaved from the start. The question about the unsaved project before it comes at the
  end, when something would really be lost, and Cancel goes back to the window.
- **The list doesn't load.** "Start without a cabinet" is always there.
- **The cabinet is edited or deleted in the list.** The project keeps its own (R6-32). The window says that there is a newer one, or that it is gone.
- **Old projects change.** The new start size is only for new ones. All exports of the version before were compared with this one.
- **Somebody who may not.** Members see the name, the size and the nuts, without buttons. This is about the screen, not about rights: every member may save
  a layout with a cabinet, because a layout file can bring one along.
- **Guard:** `cabinetPanel.test.ts`, and the checks of the cabinet in `validate`. By hand: 21 runs through the windows in a browser with a stand-in database,
  one of them on a phone.
- **Not tested:** the real database, a real phone.

## R6-36. The panel in its cabinet on paper: what could go wrong — ✅ BUILT (2026-12-30)
`cabinetSheet.ts` works out which views, the scale and every place on the paper; `cabinetPages.ts` draws the two sheets; `ExportModal` asks what the file
should show.
- **"Panel only" changes.** It must not, by one line. The renderer has new options (nuts, no margins, a scale), and without them it prints what it printed
  before. Compared with the version before: SVG, both papers, parts list and DXF of six layouts in the code, and 48 files made by real clicks. Only time
  stamps differ.
- **Somebody measures on the paper and gets a wrong size.** Both sheets have an exact standard scale, only six of them, and the SCALE cell says which. In
  finished PDFs the line with the number 800 is 800 / n long. "Panel only" fills the paper and stays NOT TO SCALE. A printer that shrinks the page to its
  margins spoils this, and the app can't see that: print in actual size.
- **PDF and DXF show different scales.** The plan of the sheet (scale, views, lines, texts in mm of paper) comes out of one function. The DXF gets the
  same plan, not a second copy of the rules (R6-39).
- **Views run into each other, or off the paper.** Each view gets the room that its picture needs, with a roof, a lamp, an open door, a title that is wider
  than the view, and a panel that is bigger than its cabinet. The largest scale that fits is taken; 1:50 and smaller only when 1:20 doesn't fit. Tested with 750
  invented sheets; all 28 real cabinets were looked at on both papers. A part that is off the plate can lie on a title, as it can lie on the
  title block with "Panel only". It is in the list of warnings (`OFF_PLATE`).
- **The panel of the maker looks like a second one behind a smaller panel.** Its lines are part of the picture. What is completely inside the place of that
  panel is left out (`linesOutside`): the panel itself, its nuts, what sits on it. A rim or a bracket that goes over its edge stays whole. The panel of the
  layout is drawn there in the middle, and its area hides what is behind it.
- **Nuts that are not behind the panel**, because it is smaller. In the cabinet they are all drawn. On the sheet with the panel alone only those behind it.
- **Dashes mean two things** (R6-35). On paper they look the same at every scale: 1.6 mm for a size that nobody confirmed, 0.5 mm, thin and grey, for a
  nut. The note LONG DASHES = SIZE NOT CONFIRMED is on both sheets when there is such a part.
- **A view that the maker didn't draw** is a plain outline in the size of the cabinet. Nothing is made up.
- **Two drawings in one file use each other's part pictures.** Both call them `pt0`, `pt1`, … Every sheet is drawn alone: a picture of its own, a file of its
  own, or its own pass of the PDF writer, which keeps their names apart.
- **The drawing of the cabinet doesn't load.** The window says so and keeps trying. "Panel only" works meanwhile.
- **Too big.** The side view of one real cabinet has 1 MB of lines. That PDF is packed: 0.4 MB, made in half a second.
- **A wrong size in the cabinet** is a mistake in the list, and the file is made anyway.
- **Guard:** `cabinetSheet.test.ts`, `cabinetPages.test.ts`; almost 100 mistakes were planted in the code on purpose, every one makes a test fail. By hand: 16 runs
  through the window in a browser with a stand-in database, on four screen sizes.
- **Not tested:** a real printer, a real phone, Safari and Firefox (two downloads one after the other).

## R6-37. The size of the plate beside it: what could go wrong — ✅ BUILT (2026-12-31)
`plateDims.ts` has the places, `toSvg.ts`, `FabricStage` and `_plate_dims` in `dxf_build.py` draw them. It is for everybody, so every drawing changes.
- **Something else moves.** The two sizes were taken out of the new files again, and the rest compared with the version before: 156 drawings and sheets, 12 DXF
  files. All the same, except the line about dashes, which is 30 mm lower. The drawing on a PDF or PNG is 2 to 4 % smaller.
- **A sheet with an exact scale gets a smaller one**, and the plate comes out half as large: 1200 mm fits at 1:5 with 18 mm to spare, and the width needs 30.
  The sizes may use a part of the empty 10 mm around the drawing area, 3 mm on the sheets of the web and up to 8 mm in the DXF. All 28 real cabinets
  keep their scale, on both papers. A panel that is almost as wide as the paper can still fall by one step (1845 mm at 1:5).
- **Numbers much too large at 1:2.** There 16 mm of the plate are 8 mm of paper. Beside the plate everything is as large as at 1:5 (`dimSize`).
  In the DXF they are 16 mm of the plate, whatever the sheet shows.
- **A program that reads the SVG cuts off what is left of 0.** The drawing is moved, so the file starts at 0.
- **They get in the way on the screen.** They can't be selected. A box or a push can begin on them, as on every empty place. Fit shows them whole on all five
  window sizes, down to 375 px.
- **The zoom buttons of a shared page hide the width**, on a phone they did. If they would lie on the drawing, it stays above them (`fitAbove`). Checked with
  three plates on five window sizes.
- **A plate of 0 mm** is a mistake in the list and has no sizes.
- **Web and DXF differ.** Both are tested with the same places. Small on purpose: slanted ticks on the screen and in the DXF, arrows on paper, as with the row heights.
- **Guard:** `plateDims.test.ts`, `cabinetPages.test.ts`, `viewport.test.ts`, 6g and 6h in `service/test_build.py`; 69 mistakes were planted on purpose, every one makes a test fail.
  By hand: 10 runs in a browser with a stand-in database.
- **Not tested:** a real printer, a real phone, GstarCAD.

## R6-38. Options of a cabinet: what could go wrong — ✅ BUILT (2026-12-31)
`cabinetOptions.ts` (pure) works out what a cabinet can have and where it goes: the side of the lock, a handle in place of the round locks, a master key lock,
a limit switch and a lamp. It changes the pictures of the cabinet before anything is drawn, so every page and every file shows the same. Without an option it
gives back the very same pictures. `CabinetOptionsForm` has the fields for it, beside the drawing in the tab Cabinet (until 2027-01-01 it was a window).
- **Somebody builds from a symbol.** Nobody has a drawing of the handle and of the master key lock (engineer: "just estimate it"). So no size of them is
  printed. But the page has an exact scale: who measures the place of the handle on paper gets half height and the edge distance of the round locks,
  which is an assumption, not a number of the maker. The switch is as large as the one that the engineer uses, the lamps are as long as makers write.
- **More than the round locks disappears.** Only lines go that are completely inside the circle of a lock. Compared line by line in all 24 real cabinets that have
  them: 104 to 110 lines of the front, the 20 lines of their heads in the side view where the maker drew them, nothing else.
- **Something that is no lock is taken for one.** A round lock is two circles in each other, 20 to 40 mm wide, at most 100 mm from one side of the door, and all
  of them above each other. A hole, a cover with locks on both sides or a square isn't one. Then nothing is replaced, and the app says why.
- **The other side, and only the lock moves.** Then lock and hinges are on the same side. So Front, Inner and the frame of Plate are drawn as in a mirror, line by line
  the same as before (checked for all 28). The panel and its nuts belong to the project and stay. Not possible with two front doors, or when something stands
  out on one side only, like a warning light: it would move too.
- **A mirror that loses lines.** One real drawing has a bend with the radius 0. Whoever turns only the end of such a command writes a path that no program reads to its
  end. `mirrorLine` reads the whole command, and there is a test with this bend.
- **A symbol lies on something else.** Next to a glass the handle goes to the middle of what is free. The master key lock keeps 40 mm from a handle, the new one or the
  maker's own, and goes to its other side when there is no room. A height that somebody typed counts as it is: outside of the door it is refused, and on the
  handle the app says so. After a lower cabinet was chosen, a height that is outside is a mistake in the list.
- **The lamp doesn't fit.** LED T8 with 8 W is 600 mm long and has to lie in the cabinet: from 630 mm width on. Below that LED T5 of 300 mm, below 320 mm none.
  The width decides, not the user, so another cabinet gets the right one by itself.
- **The lamp hides something.** It hangs in front of the panel, so it is drawn after it, on a white area. A wire duct behind it has no text on this page, instead of half
  a one. The page with the panel has everything.
- **Another cabinet is chosen later**, one that can't have all of it. The choices stay. The options and the export window say in red what is not drawn.
- **The drawing of the cabinet doesn't load.** Then nothing can be chosen. The app says so and keeps trying. Several parts of the window need the same drawing: they
  share one request and its answer (`watchPictures`), so none of them stays behind.
- **A press on an option by mistake.** Nothing asks "Use this" any more. The drawing beside it changes at once, and Undo takes one step back.
- **A value out of a newer app**: the layout opens, it is a mistake in the list, and nothing of it is drawn.
- **The page gets a smaller scale**, because the views are wider: not on A3 with any of the 28, on A4 by one step with four of them.
- **Guard:** `cabinetOptions.test.ts`, `cabinetLines.test.ts`; 157 mistakes were planted on purpose, every one makes a test fail. By hand: 9 runs in a browser with a stand-in database;
  all 28 real cabinets were looked at with every option, on both sides.
- **Not tested:** the real database, a real phone, a real printer.

## R6-39. The panel in its cabinet as DXF: what could go wrong — ✅ BUILT (2026-12-31)
`render/cabinetDxf.ts` says what is drawn where, in real mm; `service/dxf_in_cabinet.py` draws it and works nothing out. The panel itself is drawn by the
same code as ever (`dxf_build.py`), which got a few openings for it: no tags, other sizes beside the plate, a line under it.
- **"Panel only" changes.** It must not, by one line. 24 files of the version before and of this one were compared line by line, at both scales: only time
  stamps differ. In the browser the file out of the window is the one that comes without a cabinet. *On purpose, 2027-01-01 (the engineer: "do what you think
  is best"):* it got three things of the new file, too: no empty tab `Layout1`, no printed frame of the window, Thai letters in Tahoma. And it opens with all of the
  drawing in sight. 12 files compared thing by thing: 4,124 the same, 22 Thai texts in another font, nothing else.
- **PDF and DXF differ.** Both come out of the same functions (`cabinetSheet`, `drawnViews`, `withOptions`). For all 28 real cabinets, with no option and with
  all of them on both sides, the sheets were compared as pictures: every line of the PDF is in the DXF, at most 0.3 mm away, and the other way round. The one line
  more was the edge of a plate behind parts that hang over it: a DXF has no white areas. Two things are as ever in the DXF: the text on a wire duct is larger, and the
  sizes beside the panel have slashes instead of arrows.
- **Web and service don't fit together** after one of them changed. The service tests its DXF with a request that the web wrote (`cabinetDxf.example.json`), and a test of the web
  fails when that request is not up to date any more.
- **The web is newer than the service.** The site is live in a minute, the service some minutes later. The old one doesn't know the cabinet and would give the panel alone,
  without a word. The web looks into the file, and says "its new version is still starting" instead of saving it.
- **Lines behind the panel come out** when somebody takes the drawing apart. On paper a white area hid them, in a DXF every line is there. So they are cut at the
  edge of the panel (`cutOut`), for the PDF, too. Checked with 16,557 real lines and 6,000 invented ones, point by point, and all pages of the PDF look as before.
- **A lamp in front of a part.** Blocks can't be cut, so lamp and switch lie on a mask (`WIPEOUT`), as labelled stoppers do. A program that ignores masks shows
  the wire duct through the lamp. Nothing is wrong or missing then.
- **Parts are counted twice**, because the panel is in the file twice. The one in the cabinet is a block in a block. The parts list doesn't come from the drawing.
- **Circles become many short lines, or their middle is lost.** A cabinet is stored with exact quarters of circles. They become circles and polylines with
  arcs again, so CAD finds every middle.
- **One black spot on paper.** A side view has up to 15,879 lines. All lines of this file have a width of 0.09 to 0.18 mm, also those of uploaded parts, as in the PDF.
  A plot style of the office that sets widths by colour wins over it.
- **Dashes that a CAD program stretches.** Nuts and sizes that nobody confirmed have real short lines, not a CAD line type.
- **Thai letters as empty boxes.** Arial has none. Texts with Thai letters are in Tahoma, which is on every Windows.
- **Too big or too slow.** The largest real cabinet: 1 MB to the service, 1.3 seconds of work, 34 MB of memory more, a file of 3.7 MB.
- **A cabinet whose lines nobody can read** (made by hand, or by another program): the export stops and says so. Never half a drawing.
- **Guard:** `cabinetDxf.test.ts`, `cabinetLines.test.ts`, `dxfClient.test.ts`, `service/test_in_cabinet.py`; 161 mistakes were planted on purpose in the web and in the service, every one makes a
  test fail. By hand: 12 runs through the window in a browser with a stand-in database and a service of its own.
- **Not tested:** GstarCAD (the engineer opens a file before this goes live), a plot, the real database.

## R6-40. The cabinet on the screen: what could go wrong — ✅ BUILT (2027-01-01)
`render/cabinetScreen.ts` works out what is shown and where, `CabinetStage` draws it as SVG in the page. The panel lies under it, with its size, its zoom and what is
selected on it.
- **A key deletes a part that nobody sees.** Something is selected on the panel, and somebody presses Delete in the other tab. There no key reaches the panel, only
  Undo, Redo and Save. Back on the panel the same part is still selected.
- **The screen shows something else than the paper.** Both draw what `withOptions` and `drawnViews` say. In a browser the lines of four views were compared with
  the SVG file: the same, letter by letter. The second side is the mirror image, or the maker's own one if there is one. It is pale and says "Not printed".
- **A file changes** because the renderer got one more option for the screen (`bold`). 354 drawings of all real cabinets and test layouts were compared with the version
  before, letter by letter: PDF pages on both papers, SVG files, the plan for the DXF. All the same.
- **Something out of a file runs in the page.** The lines of a cabinet are only taken when they are path data (`readPictures`). The panel has drawings of parts in it, so it
  is a picture (`svgUrl`), as on a shared page.
- **Views, titles or sizes lie on each other**, or are cut. The views get their places for the window, as large as they can be, in one row or in more. Six kinds of
  cabinets in seven windows are a test, all 28 real ones were looked at.
- **Slow with many lines.** The heaviest real cabinet (almost 16,000 lines in one side view, drawn twice here) with a panel of 500 parts: the tab opens in 0.23 s, and moving it
  takes 33 ms a picture, the panel alone 25. A usual cabinet: 0.07 s and 21 ms. While the panel is in front, nothing of the cabinet is worked out.
- **Somebody wants to push the drawing and moves the lock.** Only the mouse can move it, never a finger. It is one Undo step, Escape stops it, and it can't leave the
  door. Only what the project chose can be moved, nothing that the maker drew.
- **The drawing doesn't load, or it comes too late.** The tab says so and keeps trying. An answer for the cabinet before is thrown away.
- **The server goes away while the tab is open.** It stays open and can be looked at.
- **A cabinet without a size** is a mistake in the list. The tab opens anyway.
- **Guard:** `cabinetScreen.test.ts`, `cabinetLines.test.ts`, `cabinetOptions.test.ts`; 85 mistakes were planted on purpose, every one makes a test fail. By hand: 21 runs in a
  browser with a stand-in database, also with fingers and on a phone size.
- **Not tested:** Safari and Firefox, a real phone or tablet, the real database.

## R6-41. Parts on the doors: what could go wrong — ✅ BUILT (2027-01-01)
`LayoutCabinet.parts` keeps them: kind, door, the middle of the part, size, tag and text. `render/doorDrawing.ts` says how they look, for the sheet, the DXF and the screen.
- **Somebody cuts a wrong hole.** The sizes of the operator panels (`model/hmi.ts`) come from the documents of the makers, with name and date in the file. The app shows front, hole and
  depth and says "Check the data sheet before you cut". On the sheet no size of a part is printed. A project keeps the size that it has: a change in the list changes no drawing.
  Where a maker doesn't say how large the screen is, the drawing has a sign for it: its diagonal is right, its shape is the usual one.
- **A part gets lost.** Another cabinet without a second door: the parts stay in the project, each is a mistake in the list, and they can be put on another door. "Remove" asks
  first. A part of a newer version is a red box, and it is saved as it was. A layout with damaged parts says so and isn't opened.
- **Screen, PDF and DXF show different things.** They draw the same pieces in the same order. The tests compare the plan for the DXF with the PDF page, and the DXF file with the plan.
- **The glass or a hole isn't found.** Both are looked for in the lines of the maker (`model/doorHoles.ts`): two uprights and two flat lines that belong together. In the 28 real cabinets
  the glass was found in all 9 with a second door, and in no other. Without it a part on the second door is only in its own view; without a hole a part goes to its usual place.
- **Something else is taken for a hole.** That happened: the bolts of the master key lock are as large as a lamp, and so are the round corners of some window frames. Now only what
  the maker drew counts, a round hole is a closed ring without another ring in it (that is a lock), and new parts keep off handle and locks. In the 28 real cabinets the app finds the
  three holes that are there, and nothing else.
- **A shared part is deleted although a door needs it.** `usedKeys`, `placesOf`, `replacePart` and `layoutsUsing` know the doors.
- **An older DXF service leaves the parts out** without a word. The web looks for their layer in the file. If it isn't there, there is no file, and the message says why.
- **A file changes for projects without such parts.** 354 drawings and 12 DXF files were compared with the version before: the same, letter by letter. "Panel only" of a project with
  them is the same as without, byte by byte.
- **Something out of a file runs in the page.** Places and sizes have to be numbers, else the layout isn't opened. Texts are escaped. Parts out of the library are pictures, as the panel is.
- **Letters that nobody can read.** Under a part they are as large as the paper needs, in one line or two, and get smaller when the next part is near. Below 0.8 mm on A3 there is
  a warning, also for a name plate.
- **Thai letters.** The font in the PDF has no bold ones, and the PDF writer took another font without Thai. Such a text is printed twice now, a hair beside each other. In the DXF
  they are in Tahoma Bold.
- **Somebody moves a part by mistake.** The mouse has to go 3 px first, a finger has to choose the part before. It is one Undo step, and Escape stops it.
- **Slow with many lines.** The heaviest real cabinet, 500 parts on the panel and 20 on the doors: dragging and a held arrow key take 17 ms a picture. The canvas of the panel and its
  picture are only made again when the panel changes (`usePanel`).
- **Guard:** `doorParts`, `doorHoles`, `doorLetters`, `doorDrawing`, `cabinetPages`, `cabinetDxf`, `test_in_cabinet.py`; about 200 mistakes were planted on purpose, every one makes a
  test fail. By hand: 22 runs in a browser with a stand-in database, also with fingers and on a phone size.
- **Not tested:** GstarCAD, Safari and Firefox, a real phone or tablet, the real database.

## R6-42. Fans and filters: what could go wrong — ✅ BUILT (2027-01-01)
`LayoutCabinet.fans` and `.filters` keep the side, the size and the height of each, nothing else. Left and right it is in the middle of the side, and where that is comes from the
drawing of the cabinet (`model/cabinetSides.ts`).
- **One sits on the door, on the roof or beside the cabinet.** The app finds the free field in the lines of the maker: only the edges of a side and of its door are as high as the cabinet, and
  the widest field between two of them is the side. That was right in all 28 real cabinets. If it is wrong in another drawing, there is a warning that isn't true. It locks nothing: every height can be
  typed, and a size is only grey when the cabinet isn't deep enough for it.
- **The side that the maker didn't draw** is the mirror image of the other one, with handle and master key lock: on the screen, on the sheet and in the DXF. If the maker drew both, each is its own.
- **The sheet gets another scale** when a second side comes onto it. The letters under the parts on the doors and the room between two covers follow it.
- **A file changes for projects without fans.** 466 drawings and 5 DXF files were compared with the version before, letter by letter: the same. "Panel only" and the page of the panel are the
  same with and without them, byte by byte.
- **Two on top of each other.** What the app places never lies on another one. What somebody types or drags stays where it is. Then both are red on the screen, and the list says it.
- **Another cabinet.** They go to the same share of its height, and from there to where there is room. A size that is too large for it stays and is a warning: a smaller fan moves less air, so only
  a person can decide that.
- **The drawing of the cabinet comes late, or not at all.** Until it is there nobody knows where there is room: the buttons are grey, and only the ones on top of each other are in the list.
- **Somebody takes the size of the cover for the hole.** The app says "4 inch, 150 mm" and "6 inch, 255 mm": what people see from outside. It doesn't know the hole.
- **An older DXF service** puts them on another layer, or can't draw two sides. The web looks for the layer `SIDE_PARTS`: without it there is no file, and the message says why.
- **A size or a side of a newer version** is a mistake in the list and isn't drawn. People can choose again, and nothing else of the project is lost.
- **Slow with many lines.** The heaviest real cabinet with 500 parts on the panel and 20 on the doors: dragging a fan and a held arrow key take 17 ms a picture. The field is looked for once for
  each cabinet (0.1 s for the heaviest one), and the lines of the sides are only worked out again when another side comes onto the sheet.
- **Guard:** `covers`, `cabinetSides`, `cabinetSheet`, `cabinetPages`, `cabinetDxf`, `cabinetScreen`, `doorDrawing`, `test_in_cabinet.py`; 160 mistakes were planted on purpose, every one that
  changes something makes a test fail. By hand: 21 runs in a browser with a stand-in database, also with a finger and on a phone size.
- **Not tested:** GstarCAD, Safari and Firefox, a real phone or tablet, the real database.

## R6-43. The depth check: what could go wrong — ✅ BUILT (2027-01-01)
Every part is a box: its place from the front, and its depth. `model/cabinetDepth.ts` finds the doors and the plate in the side view, `model/depth.ts` says what faces what.
- **People trust a green box, and the number behind it is wrong.** The worst case. So nothing is filled in silently: a part of the library without a depth isn't checked, the right side names it, and as
  long as one is missing it says "enough room so far". What is only usual (lamps, buttons, meters, fans) is dashed and called an estimate, also in the list.
- **The plate is taken from a wrong line.** It has to be as high as in the plate view, at the same height and in the back half; of several the best one counts. Right in all 19 real cabinets
  whose drawing shows it, and none was found in the 9 others: there somebody types it. The same for the second door: right in all 9. Both numbers stand at the right side and can be typed over.
- **Another cabinet** forgets the numbers that were typed for the one before.
- **A wrong alarm** makes people stop reading. Side by side counts as free, whole mm are compared (29.6 is 30), a fan only counts when it is in the way, and each thing on a door has one line, however
  many parts it meets. Of a wire duct only the piece in the way is coloured.
- **Not checked:** a door while it swings, what stands out in front of the second door (the heads of buttons), locks, lamp and limit switch, frames of doors, bundles of wires. The depth of most HMIs in the
  list is with the front frame, so it is some mm too careful.
- **A database without the new column.** The parts are read with `*`, so the library is there all the same, and the number is only sent when somebody typed one. Then the app says that it was not saved.
- **A file changes.** The boxes are only on the screen. 578 drawings and DXF plans were compared with the version before, letter by letter: the same.
- **The pictures of a cabinet are big** (0.1 to 1.4 MB). They are only loaded for the check when a part has a depth, or something is on a door or a side.
- **Slow with many lines.** The heaviest real cabinet, 500 parts on the panel and 20 on the doors: dragging a part on a door takes 17 to 20 ms a picture.
- **Guard:** `cabinetDepth`, `depth`, `depthDrawing`, `covers`, `cabinet`, `cabinetPanel`, `cabinetEntry`, `validate`, `libraryStore`; 132 mistakes were planted on purpose, every one that changes
  something makes a test fail. By hand: 16 runs in a browser with a stand-in database, also on a phone size.
- **Not tested:** Safari and Firefox, a real phone or tablet, the real database.

## R6-44. Spec lines on the sheet: what could go wrong — ✅ BUILT (2027-01-01)
`LayoutCabinet.lines` keeps up to ten texts, as somebody typed them. `model/specLines.ts` has the rules, `model/cabinetSheet.ts` finds the room for them.
- **A wrong size or a wrong steel on the sheet.** The worst case: a shop builds it. In one series the steel differs from size to size, so a saved line with a number would be wrong for the next cabinet. That is
  why the lines of a series are saved with marks (`{W} × {H} × {D}`, `{T}`), and the numbers always come from the cabinet that is there. When another cabinet is chosen, only its own size and the number behind
  "เหล็กหนา" change. Any other number stays. Nobody knows the steel: an X in the line, and a warning that leads to it.
- **The title block itself is wrong.** It was in 10 of 27 real files, compared with the maker's catalog (2027-01-01). The check window says so now: compare the number before you save.
- **The app reads the steel wrong in a file.** It only takes a number with "mm.t" behind it, and only if there is no second one that differs. Right in all 27 real files of one maker; none was found in the 28th. The
  number stands in the check window, so a person sees it before it is saved.
- **Somebody replaces the lines of the whole team.** The app shows the ones that would be gone, and asks. As long as the saved ones didn't load, nobody can save. No layout changes by it, and the nightly backup has them.
- **A view lies on the lines.** Never: all the views are above them, or all of them beside them. So a cabinet that fills the sheet gets the next smaller scale (3 of 28 real ones on A3). Letters on the doors follow
  that scale, on the screen, too.
- **The letters look mixed.** One Thai letter, and the whole block has the font for Thai letters, also the lines in English: Sarabun in the PDF, Tahoma everywhere else. A computer without Tahoma shows a PNG or SVG in
  its own font; the width is estimated for the wider of both, so nothing goes over the edge.
- **Typed text gets lost.** Every letter counts at once, one box is one Undo step, "Remove" for the cabinet asks first. A press on the lines in the drawing used to leave the cursor in the drawing, so the first letters
  went nowhere: found by a test with a real mouse, and solved (`editor/useDoors.ts`, `SpecLayer.tsx`). The same place prevents a late click after a tap on a phone.
- **A file changes for projects without lines.** 1138 drawings, screens and lists of mistakes, and 5 DXF files were compared with the version before, letter by letter: the same.
- **A project of a newer version has more than ten lines.** They stay in the project, and the list says that this app can't print them.
- **Guard:** `specLines`, `cabinetSheet`, `cabinetScreen`, `cabinetPages`, `cabinetDxf`, `pdfText`, `cabinet`, `cabinetPanel`, `cabinetEntry`, `cabinetOptions`, `validate`, `specLinesStore`, `test_in_cabinet.py`; 167 mistakes were
  planted on purpose, every one that changes something makes a test fail. By hand: 19 runs in a browser with a stand-in database, also with a finger and on a phone size. Typing with the heaviest real cabinet and
  500 parts: 17 ms a letter.
- **Not tested:** GstarCAD, Safari and Firefox, a real phone or tablet, the real database.

## R6-45. The cabinet in the parts list: what could go wrong — ✅ BUILT (2027-01-01)
`model/cabinetBom.ts` counts the cabinet and what is on it, `model/bom.ts` puts that above the panel. What somebody types in the list stands in `LayoutCabinet.bom`, one entry for each line.
- **Somebody orders two cabinets.** Many projects have the cabinet, its fans and its name plates as lines that were typed by hand. They look like lines that are counted now, so the list shows both and asks, and the
  Export window warns before a DXF. Nothing goes away by itself. It is a hint by words, numbers and models: a line in other words, for example in Thai, isn't found.
- **A wrong brand in an order.** The app writes only what somebody chose: size, colour, brand and model of an operator panel. Everything else is a dash until a person types it.
- **A typed text lands on the wrong part.** It belongs to a line that says what it is ("lamp Red"), not to a place in the list. So another lamp, another order or another cabinet doesn't move it. The brand and the
  model of a cabinet belong to that cabinet only: another one has its own.
- **An old word comes into a new order.** The list offers what the team typed for the same line in the last 50 saved layouts that have such words (`store/bomWordsStore.ts`). It shows an example, somebody has to press
  the button, and the lines that got words are blue until the window closes. Only where nobody has typed anything, never a number, and nothing when the server doesn't answer.
- **The list is short without a word.** A part that this version doesn't know and one that is missing from the library are in it, in red. What was chosen but can't be drawn on this cabinet is in it, and the list says so.
- **Two people get two lists.** Only as long as the feature was for admins (until step 13, R6-47): for a member it was the list of the panel. Now everybody has the same one.
- **A file changes for everybody else.** 420 lists and DXF requests, and 1138 drawings, were compared with the version before, letter by letter: the same.
- **Guard:** `cabinetBom`, `bom`, `cabinet`, `cabinetDxf`, `test_in_cabinet.py`; 107 mistakes were planted on
  purpose, every one makes a test fail. By hand: 15 runs in a browser with a stand-in database, also on a phone size.
- **Not tested:** GstarCAD, Safari and Firefox, a real phone or tablet, the real database.

## R6-46. A share link with the cabinet: what could go wrong — ✅ BUILT (2027-01-01)
`projects.share_view` says what a link shows, `shared_project` in `supabase/schema.sql` decides what leaves the server (both since step 1). `share/ShareViewer.tsx` is the page, `editor/ShareModal.tsx` the window.
- **Somebody outside sees more than they should.** The choice is made on the server: with `panel` it sends no cabinet, no spec lines, no part of a door and no pictures (tried in `test_schema.sql`). Every link starts
  with `panel` in the database, a new one after Revoke too. In the window the cabinet is chosen already for a layout that has one, as in the engineer's design: the pictures show what the others get.
- **What people typed in the parts list goes along** with the cabinet: makers and models stand in the BOM of the page. That is wanted, like the texts of the library parts.
- **The choice lands on another link.** It only changes the link that the window shows. If somebody revoked it meanwhile, or made a new one, nothing changes and the window says so.
- **A drawing out of the database runs something in the browser of a client.** The lines of a cabinet are path data that `readPictures` has checked, texts are text, and parts of the library are pictures, as in the editor.
  A cabinet that is damaged or has no pictures isn't shown: the page shows the panel and says that it isn't complete.
- **The page shows something else than the sheets.** It has only the sides that are printed. Parts that can't be drawn are red, and the page says so.
- **It shows an old version.** Always the saved one, as ever. The window says now when there is something that isn't saved.
- **The drawing in the editor changes by it.** It is the same component. 1138 drawings and screens are as before, letter by letter. New, and wanted: in a window lower than 420 px the spec lines stand beside the views.
- **Guard:** `projectStore`, `cabinetScreen`, `viewport`, `test_schema.sql`; 41 mistakes were planted on purpose, every one makes a test fail. By hand: 16 runs in a browser with a stand-in database, in five sizes.
- **Not tested:** a real phone or tablet, Safari and Firefox, the real database.

## R6-47. The cabinet for everybody: what could go wrong — ✅ BUILT (2027-01-01)
Until now everything about cabinets asked `openCabinets`, and that asked for an admin. Now it asks for the server only, and `isAdmin` decides about the list alone (`App.tsx`, `CabinetsModal.tsx`).
- **Somebody changes the list for the whole team by mistake.** Add, edit and delete are for admins. The database lets any member add a row, like a shared part: a layout file can bring a cabinet that this database
  doesn't have, and it is stored with the layout, not shown in the list. Replace and hide are for admins there, too (`test_schema.sql`).
- **A member changes the spec lines of a series for everybody.** That is wanted, as in the engineer's design. The app shows the lines that would be gone and asks.
- **An old tab is still open somewhere.** Without a reload a member has no tab Cabinet, and the files show the panel. Saving there keeps the cabinet and everything on it, as since step 1.
- **One more window for people who don't need a cabinet.** New asks for a name and a cabinet, and "Start without a cabinet" is one click, also while the list is still on its way. PDF, PNG, SVG and DXF only ask when the
  layout has a cabinet.
- **No server.** The list can't be there, and the tab says so. A layout that has its cabinet can be changed, printed and kept as a file; without the pictures of the cabinet the app says that they didn't load. Without a
  cloud at all the tabs only come with a layout that has a cabinet.
- **The depth of a shared part is missing.** Only an admin can type it. The window of the part says so, and the part stays in the list of those that are not checked.
- **The list is empty, or it doesn't load.** New says which of the two it is, and "Start without a cabinet" still works.
- **Guard:** no new logic, so no new unit tests: the 1181 there are still pass, and `test_schema.sql` holds who may write what. By hand, in a browser with a stand-in database: all
  checks about cabinets as an admin, the same as a member where a member can do it, and 14 new ones for a member, without the server, without a cloud, with an empty list, and in five sizes.
- **Not tested:** a real phone or tablet, Safari and Firefox, the real database.

## R6-48. A second look at who can send what — ✅ FIXED (2027-01-01), needs one re-run of `supabase/schema.sql`
- **The DXF service looked at the sign-in after it had read the request.** FastAPI works like that with `Depends`. Now `gate.py` stands in front of all endpoints: who is it, how much comes, and only then the body is read. A new
  endpoint is behind it by itself. The pages that describe the service are off.
- **One drawing could keep everybody waiting.** `/upload` counts what would be drawn before it draws it (blocks inside blocks count as often as they are used), and works beside the others. Limits: 20,000 things in a part (the
  biggest real one has 2,000), 10,000 parts in a layout, 10 MB for an export, no single dashes in a drawing of more than 10 m.
- **No clear answer from the access list** was a yes. Now it is one only for who was on the list in the last day. **Before this goes live, `/health` has to say `"access_list": true` once after a DXF export:** else the
  database never answers that question, and nobody would get a DXF.
- **The drawing of a part comes out of files and share links.** A list of what is not allowed is never complete, so `onlyDrawing.ts` is a list of what is. The PDF reads the sheet as a picture, not as a piece of a web page
  (`svgElement.ts`), and the ids in it are written like all other texts.
- **The database believed who saved a layout and when.** Triggers say it now, so the last 20 versions are the last 20, and "owner or admin deletes" holds. A member can only store a hidden cabinet (one that came with a file).
- **Old libraries.** All of the service are new; the web tools, too. What `npm audit` still shows (jsdom, in Fabric) is for a server and is not in the page.
- **Same files as before?** 48 files of the app (PDF, PNG, SVG, DXF, CSV, ZIP) old against new: the same. In the service 25 real parts, 7 cabinets and 8 drawings: the same.
- **Guard:** `test_gate.py`, `test_auth.py`, `test_schema.sql`, `onlyDrawing`, `toSvg`, `bom`.
- **Not tested:** the real gateway of Supabase, Render with the new libraries.

## R6-49. What a test of real use found in 1.1.0 — ✅ FIXED (2027-01-01)
- **Green meant "nothing found", also when nothing was compared.** `Room` in `model/depth.ts` has a fourth value, `unknown`: no place of the plate, or a second door whose place nobody knows. The list says it once (`NOT_CHECKED`),
  and deeper than the cabinet is always a mistake.
- **A size nobody typed.** HMI "Another one" took over the size before it. `DoorPart.confirm` marks it until somebody ticks the box. An older version of the app ignores the mark.
- **A fan and the side duct** really are in each other's way in cabinets with 25 mm beside the panel. `model/fanRoom.ts` does what the shop does by hand; parts that stand in the way of the moved piece are shown as before, not moved.
- **Back:** one extra step in the history of the browser while a window is open (`lib/backKey.ts`), taken away with the last one. Android closes a window by itself first; then the step goes, too.
- **Changed in old drawings:** the text on a wire duct that is shorter than its text. Nothing else.
- **Guard:** `depth`, `fanRoom`, `backKey`, `decimalComma`, `confirm` by `doorDrawing` and `cabinetBom`, `toSvg`, `test_build.py`. By hand in a browser: all checks as admin and as member, and ten new ones.
- **Not tested:** the Back key of a real phone.

## R6-50. Wire ducts in the BOM — ✅ DONE (2027-01-02)
- **Adding up the lengths orders too few.** Nine pieces of together 5570 mm are three ducts of 2 m by adding, but then two of them have only 35 mm left for three cuts. And a rest that is too
  short for the next piece is lost, because nobody joins two short ones. So `model/cutting.ts` works out how to cut: first-fit from the longest, and only if that could be one too many, all ways, with a limit of 20,000 tries.
  At the limit it can say too many, never too few.
- **Lengths on paper:** nobody wants them there. They are not in the rows of the BOM (`model/stock.ts` has them, `BomModal.tsx` and `FabricStage.tsx` ask for them), and a test looks for them in every file.
- **Counted twice:** people typed ducts by hand before. `typedTwice` finds those lines, and a person decides.
- **Typed words** are in `LayoutModel.bom_texts`, not at the cabinet: a layout can have none. An older version of the app keeps them and doesn't show them.
- **Changed in old layouts:** the BOM has one line more for each size of duct. The drawing is the same.
- **A duct longer than 2 m** counts as whole ones and a rest, and the window says that it needs a joint.
- **Guard:** `cutting`, `stock`, `cabinetBom`, `bomWordsStore`, `cabinetDxf.example.json` (the DXF service builds it, too).

## R6-51. DIN rails — ✅ DONE (2027-01-02)
- **A DXF has no white behind the parts**, so a whole rail would shine through them. `railLines` in `model/rails.ts` works out what people see of it, and all drawings get these lines: canvas, SVG, paper and the DXF.
  The service only draws them, as it does with the red boxes. If somebody moves a part in CAD, there is a hole in the rail.
- **Rails that nobody asked for:** only the first part of an empty row brings one. An old layout changes when somebody presses a button, never by itself. A rail whose last part is dragged away or deleted
  goes, too: else every part that is added with a click and then dragged to its row would leave a rail behind, and the BOM would order it.
- **A rail that stays behind:** it belongs to its row in `rows.ts`, `marquee.ts` and `App.tsx` (arrow keys). Its ends follow the ducts in one place for every change, `railsKeepEnds` in the `set` of `App.tsx`.
- **The last row often has no duct below it**, so a rail doesn't belong to a row of `detectRows` but to parts that share a line (30 mm).
- **Not everything sits on a rail:** so far the app knows only the ground bar (by its category). Everything else people do by hand, until a part can say it (step 3).
- **An old service leaves rails out without a word:** the web looks for the layer `DIN_RAIL` in the file. The service refuses more than 20,000 lines.
- **Turned sets** ran from left to right, whatever their angle. Changed in `sets.ts` and `dxf_build.py`. Layouts with such a set look different now; it was wrong before.
- **Guard:** `model/rails.test.ts`, `render/rails.test.ts`, `stock`, `dxfClient`, `test_build.py`, `test_in_cabinet.py`, `test_gate.py`.
- **Not tested:** GstarCAD itself.

## R6-52. Parts that don't sit on a DIN rail — ✅ DONE (2027-01-02)
- **Who says it:** a person, once for each part (`off_rail`). Nobody said it: only the category "Ground bar" counts, never a guess from the name.
- **An end that moves by itself:** `railsKeepEnds` moves only an end that is where the app would put it (`endsOf`). One that somebody dragged or typed stays. An end beside another rail stays, too: two rails in one
  row must not grow into each other.
- **In the middle of a row** a rail is not divided by itself: somebody may be dragging the part to the end of the row. The list says it (`RAIL_UNDER_PART`), and Fit makes two.
- **A tick changes all layouts, but only this one at once:** the rails of another layout are as long as before, because nothing there tells a chosen length from an old one. Its list says that a rail goes
  under the part, a click on that line selects the rail, and Fit makes it right.
- **The database:** one new column. Without it the app works as before, only the tick of a shared part isn't saved, and the app says so (as with the depth).
- **Guard:** `model/rails.test.ts` ("parts that don't sit on a rail"), `libraryStore`, `supabase/test_schema.sql`.
