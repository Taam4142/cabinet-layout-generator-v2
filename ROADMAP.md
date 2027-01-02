# Roadmap — Cabinet Layout Generator (Phase 2+)

Living backlog. Shipped work is recorded in [CHANGELOG.md](CHANGELOG.md); this file is what's
**next** and what's **deliberately deferred** so good ideas don't get lost. Every item still obeys
the one law (CLAUDE.md §0): deterministic code draws/counts, a human reviews in CAD, the AI never
invents geometry or part data.

## Done

- **Phase 1** — single-user editor (Fabric.js) + all exports (DXF via ezdxf service, SVG/PDF/PNG
  in-browser), every part a named/countable DXF block.
- **Phase 2 · Slice 1** — Supabase auth + email allowlist, cloud-saved shared projects
  (last-write-wins), local-only graceful degrade.
- **Phase 2 · Slice 2** — durable uploaded blocks in Supabase Storage, JWT-secured service
  (HS256 + asymmetric/JWKS), shared `library_items` catalog, category picker.
- **Library** — empty-start palette, categories 1–8 (incl. 6 Stopper / 7 Slim Stopper /
  8 Accessories), "Add label plate" locked pairs, custom parts.

## Done (recent)

### BOM (Bill of Materials) export — COMPLETE
Shop-drawing format matched to the engineer's real BOM: ITEM NO. (equipment tags) · DESCRIPTION ·
MANUFACTURER · MODEL · QTY. Pure tested core (`model/bom.ts`); per-part data entered at upload + editable
in the panel and the ✎ Edit-part dialog; **manual BOM-only rows** (`model.bom_extras[]`) for items not on
the plate (cabinet, name plates, lamp, fans, outlets), edited in the BOM modal; CSV download; saved with
the project.
- Shipped polish: ITEM NO. collapses consecutive tag runs to ranges ("B101–B112").
- ✅ Printable/PDF BOM — DONE (2026-07-08): multi-page drawing sheets (AMR frame + title block) from
  the BOM dialog; word-wrap, pagination with repeating header, page numbering (`model/bomsheet.ts`).

## Now / In progress

_**Feature-driven.** The hardening block is done (below) except the deferred tech-debt item.
Build what real cabinet work bumps into next; the best recent features (insert-beside, set caps,
marquee, folders, tag ranges) all came from real-use friction, not a backlog._

## Hardening block — COMPLETE except #8 (from [docs/RISK_REVIEW.md](docs/RISK_REVIEW.md), 2026-07-02)

A whole-project risk review ranked what can actually hurt us; **R1–R6 + the CI gap are all fixed**
(2026-07-02→03). Full reasoning (the *why* and the failure stories) lives in the review doc. Only
the tech-debt item (#8) remains — deliberately deferred (see the **Deferred** section below).

1. ✅ **Unsaved-changes guard** — DONE (2026-07-02): dirty tracking via save-snapshot comparison,
   "● unsaved" chip, `beforeunload` warning, confirm on New/**Open** (Open previously discarded
   silently), and a crash-safe localStorage draft with restore-on-launch. → R2
2. ✅ **Multi-user safety** — DONE (2026-07-02): "saved by <name> <when>" in the top bar + Open list;
   Save is a compare-and-set against the opened version and warns (overwrite / keep unsaved) on a
   conflict. The concurrent-clobber guard. → R3
3. ✅ **Project revisions + backup** — DONE (2026-07-03): every Save keeps a revision (last 20,
   DB-trimmed; ⟲ History in the Open dialog restores into the editor as unsaved work) + a nightly
   backup Action dumping projects/library/allowlist to the private `backups` Storage bucket
   (day-of-month rotation). Provisioning: re-run schema.sql, create the bucket, add the
   SUPABASE_SERVICE_KEY Actions secret. → R1
4. ✅ **Upload size cap** — DONE (2026-07-03): `/upload` reads in chunks and 413s past 20 MB. → R4
5. ✅ **Assembler harness in CI** — DONE (2026-07-03): `test_build.py` builds a synthetic sample DXF
   in memory (no OneDrive dep); CI runs it + test_auth + test_upload_rail on every push.
6. ✅ **Shared-part delete: cross-project warning** — DONE (2026-07-03): static warning for shared
   parts + cap-aware current-layout check. → R5. Since 2026-12-25 a real check: a part that a saved
   layout uses can't be deleted. → R6-8
7. ✅ **Orphaned lib-item cleanup on save** — DONE (2026-07-03): `cleanProjectLocal` drops unplaced
   label-plate/custom items (keeps uploads). → R6
8. ✅ **Docs refresh + `App.tsx` split** — DONE (2026-07-10); the hardening block is fully closed.
   - `App.tsx` 1190 → ~510 lines: views extracted to `editor/Toolbar` / `LibrarySidebar` /
     `PropertiesPanel` / `OpenDialog`, cloud handlers grouped into `store/useCloudProjects`.
     Pure refactor, browser-smoke-tested.
   - `guide.html` + README rewritten to the current tool: shared catalog + empty-start palette,
     sets with caps + insert-beside, marquee/select-row/Ctrl+A, folders + revisions + drafts,
     the BOM (CSV / PDF sheet / DXF tab), drawing sheets + title block, Thai support.

## The panel in its cabinet — DONE (2026-12-30 to 2027-01-01)
Built in 13 steps, for admins only until the last one.
- ✅ **Step 1, room for it** — DONE (2026-12-30): model, checks, database, backup, layout file, share link ([docs/RISK_REVIEW.md](docs/RISK_REVIEW.md) R6-32).
  Nothing on the screen yet. **To do by the engineer:** run `supabase/schema.sql` once (docs/PHASE2_SETUP.md, "Room for cabinets").
- ✅ **Step 2, reading a cabinet drawing** — DONE (2026-12-30): `POST /cabinet` of the DXF service and `web/src/model/cabinetFinder.ts`
  (RISK_REVIEW R6-33). Nothing on the screen yet.
- ✅ **Step 3, the list of cabinets** — DONE (2026-12-30): **Cabinets…** in the top bar, for admins only: add DXF drawings, check them and
  mark by hand what the app didn't find, edit, delete (RISK_REVIEW R6-34). **To do by the engineer:** add the first cabinets.
- ✅ **Step 4, a cabinet for a project** — DONE (2026-12-30): New asks for it (admins), choose, change and remove it on the right side, the nuts on the
  drawing, a warning for a panel that is too big (RISK_REVIEW R6-35). For everybody: a new project starts with a panel of 700 × 1500.
- ✅ **Step 5, the panel in its cabinet as PDF, PNG and SVG** — DONE (2026-12-30): two sheets with an exact scale, and a window that asks what the file
  should show (admins, projects with a cabinet). "Panel only" is as before (RISK_REVIEW R6-36).
- ✅ **Step 5b, the size of the plate beside it** — DONE (2026-12-31): on the screen, on shared pages and in all files, for everybody (RISK_REVIEW R6-37).
- ✅ **Step 5c, options of a cabinet** — DONE (2026-12-31): side of the lock, handle, master key lock, limit switch and lamp for each project (admins), in one
  window with a picture, and on the page with the cabinet (RISK_REVIEW R6-38).
- ✅ **Step 6, the panel in its cabinet as DXF** — DONE (2026-12-31): one file in real size with the tabs CABINET, PANEL and BOM, the same scales and places as in
  the PDF (admins, projects with a cabinet). "Panel only" is as before (RISK_REVIEW R6-39).
- ✅ **Step 7, the cabinet on the screen** — DONE (2027-01-01): a tab beside the panel, with the views of the sheet and both sides, one view alone if you like. The
  mouse moves handle and master key lock (admins, RISK_REVIEW R6-40). Since 2027-01-01 the options of step 5c stand there, too, instead of in a window.
- ✅ **Step 9, parts on the doors** — DONE (2027-01-01), before step 8: HMI, name plate, lamps, buttons, selectors, meters and parts of the library on the front door, on a
  second door behind its glass, or beside the panel; on the screen, on paper and in the DXF (admins, RISK_REVIEW R6-41).
- ✅ **Step 8, fans and filters** — DONE (2027-01-01): none, one or two of each on the sides of the cabinet, 4 or 6 inch, moved with the mouse or typed; on the screen, on paper and
  in the DXF (admins, RISK_REVIEW R6-42).
- ✅ **Step 8b, depth check** — DONE (2027-01-01): every part as a simple box in the side views, green, yellow or red, and in the list when two are too near (admins, RISK_REVIEW R6-43). A part of the
  library has a depth now (`supabase/schema.sql` was run for it on 2027-01-01; docs/PHASE2_SETUP.md, "Depth of a part").
- ✅ **Step 10, spec lines** — DONE (2027-01-01): up to ten lines of text at the bottom right of the sheet with the cabinet, saved for a series if the team wants, with the size and the steel of the cabinet
  that is there; in PDF, PNG, SVG and DXF (admins, RISK_REVIEW R6-44).
- ✅ **Step 11, the cabinet in the parts list** — DONE (2027-01-01): the cabinet and all that is on its doors and sides in a group above the panel, one line for each colour, with boxes for what the app can't know;
  it asks about lines that somebody typed by hand before (admins, RISK_REVIEW R6-45). What the team typed in its last projects is offered in the next one.
- ✅ **Step 12, shared pages with the cabinet** — DONE (2027-01-01): whoever makes a link chooses if it shows only the panel or the panel in its cabinet, and can change it later; the page has two tabs then
  (admins, RISK_REVIEW R6-46).
- ✅ **Step 13, for everybody** — DONE (2027-01-01): the whole team chooses cabinets and uses all of the above, only admins change the list. In the user guide and the README, with a picture and a video (RISK_REVIEW R6-47). Released as v1.1.0.

## Wire ducts and DIN rails in the BOM — DONE (2027-01-02)
- ✅ **Step 1, wire ducts** — DONE (2027-01-02): one line for each size with how many pieces of 2 m to buy, how to cut them (only in the window of the BOM), and the lengths on
  the plate (only on the screen). [docs/RISK_REVIEW.md](docs/RISK_REVIEW.md) R6-50.
- ✅ **Step 2, DIN rails** — DONE (2027-01-02): under the parts of each row, flat or upright, with a length that people can change; in all files and on the share link, and in the BOM in pieces
  of 1 m. A set that stands upright runs from top to bottom. [docs/RISK_REVIEW.md](docs/RISK_REVIEW.md) R6-51.
- ✅ **Step 3, parts that don't sit on a rail** — DONE (2027-01-02): a tick box at each part; the rail stops before it and follows it. [docs/RISK_REVIEW.md](docs/RISK_REVIEW.md) R6-52.
  **To do by the engineer:** run `supabase/schema.sql` once, then tick the receptacle, the modem and the PoE switch (docs/PHASE2_SETUP.md).

## Backlog (deferred, in rough priority order)

### What the real-use test found (2026-12-25) — ✅ DONE, one step by the engineer is left
45 numbers in the engineer's report (steps and causes are there). 46–49 come from a second list, written for the same
version (`5355c4f`): 23 of its 27 points were in the report already. 50–55 were found while fixing.
**"Continue to fix" (engineer, 2026-12-25).**
- **Fixed:** all 55 ([docs/RISK_REVIEW.md](docs/RISK_REVIEW.md) Round 6). The new ones: 50 letters inside
  parts could not be seen on paper · 51 with real part drawings every change stopped the editor for 2 seconds · 52 masks and
  double lines inside parts were missing in the DXF · 53 a finger that dragged on an empty place made the drawing disappear · 54 a
  colleague could write more in their own profile than the display name · 55 the nightly backup and three lists ended at 1,000 rows.
- **Decided with it:** taking an email off the access list locks its owner out at once (RISK_REVIEW R6-30).
- **To do by the engineer:** run `supabase/schema.sql` once more, for 46, 54 and the lock-out (docs/PHASE2_SETUP.md, "Access list").
- **To do by the engineer before early 2027:** the new Supabase keys, or the whole app stops (docs/PHASE2_SETUP.md, "New Supabase keys").

### 1. Audit log / activity trail — ✅ DONE (2026-07-21)
`project_events` (append-only; `project_id` → null on delete so deletes stay auditable, name
snapshotted) + RLS (members read, insert own, no update/delete). Client logs create/save/duplicate/
delete/share/unshare best-effort (actor from session); the History dialog (⟲) shows the trail as an
**Activity** section beneath the restorable saves. Needs one `schema.sql` re-run.

### 2. Security hardening (VibeSec review, 2026-07-21) — plan ready, not built
Posture is strong (8.2/10); these close the review's gaps. **Full implementation spec (exact file/
code/test/deploy) in [docs/SECURITY_HARDENING.md](docs/SECURITY_HARDENING.md); risk register in
[docs/RISK_REVIEW.md](docs/RISK_REVIEW.md) Round 3.** In order:
- **Commit 1 (M1+M2):** service fail-closed (`REQUIRE_AUTH=1`) + centralize block-id validation in
  `store.py` (close the `/export` path-traversal gap). Fully unit-testable.
- **Commit 2 (M3):** add `web/public/_headers` CSP + security headers; verify on a Cloudflare preview.
- **Commit 3 (M4, optional):** DOMPurify at the browser export entry points (belt-and-suspenders on CSP).
- **Config (§4):** Render `REQUIRE_AUTH=1`; keep `ALLOWED_ORIGINS` exact.

### 3. Harden + custom domain
- Settle the **final domain** before re-wiring OAuth (CLAUDE.md §6 — callbacks are per-domain).
- Point Supabase OAuth redirect + Cloudflare Pages custom domain at it; tighten the service
  `ALLOWED_ORIGINS` / CORS and re-confirm the allowlist.
- Full **end-to-end verification across two allow-listed teammates** (upload → shared library →
  cross-project reuse → secured export).

### 4. Phase 3 — share-link + bundle (from CLAUDE.md §6) — ✅ COMPLETE
- ✅ **Share link** — DONE (2026-07-10): revocable `?share=<token>` viewer (live latest save,
  view + PDF/PNG/BOM only) via a SECURITY DEFINER exact-token RPC; RLS stays closed. Toolbar
  **Share** creates/copies/revokes. Needs one `schema.sql` re-run.
- ✅ **Bundle export** — DONE (2026-07-10): toolbar **Bundle** → `<name>.bundle.zip` with the layout
  JSON envelope + every placed uploaded part's raw DXF (via the new auth-guarded `GET /block/{id}`)
  + README. Pure core `model/bundle.ts`; `test_block.py` harness in CI.

### Smaller polish / known limitations
- Service free-tier cold start ("waking service…"); keep-alive cron mitigates but Render still
  sleeps — a missing-block export now returns a clear 422 (re-upload hint).
