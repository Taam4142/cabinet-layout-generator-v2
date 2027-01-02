# Reference — palette · folder tree · stack (Cabinet Layout Generator)

_The lookup card. Values here are pulled from the code (not invented); when code and this file
disagree, the code wins — fix this file in the same commit. Companion docs: [WORKFLOW.md](WORKFLOW.md)
(how we work), `SKILL.md` (architecture), `CLAUDE.md` (laws)._

---

## 1. Color palette

### Brand / UI (App.css, auth.css)
| Role | Hex | Notes |
|---|---|---|
| **Primary (action blue)** | `#2f6fed` | buttons, focus, selection, links; hover, and letters on a blue tint `#235fd1` |
| Primary focus ring | `rgba(47,111,237,.15)` | inputs (`:focus-within`) |
| Soft-blue fills | `#eef3ff` `#f5f8ff` `#e9f0ff` `#dbe8ff` | hovers, drop-target, list hover |
| Headings / strong text | `#1a1a1a` | body text `#444`, subheads `#374151` |
| Muted text | `#5b6470` | the only grey for quiet texts, also hints and placeholders; badge text `#4b5563`. Lighter ones can't be read |
| Borders (grey ramp) | `#e3e3e3` `#ddd` `#eee` `#d6d6d6` `#cfd4dc` `#d0d5dd` `#cfd8e3` | pick the nearest existing one — don't add new greys |
| Card / panel bg | `#fff`, `#fafafa` | page bg `#eef0f2`, stage bg `#e9ecef` |
| Folder header | `#f0f3f8` (hover `#e7edf6`), count badge `#dbe3ee` | Open-dialog groups |
| Behind a window (`.modal::backdrop`) | `rgba(0,0,0,.4)` | shadows `rgba(0,0,0,.12/.2/.25)` |

### Window widths (App.css, Toolbar.tsx)
| Below | What changes |
|---|---|
| 1400 / 1240 px | the File / Export buttons are a menu |
| 1100 px | no app name and no "DXF service: online" in the top bar |
| 900 px | one of Parts, Drawing, Details at a time; everything is 36 px high or more (also on every touch screen) |
| 600 px | menus as wide as the screen; the lines of the BOM and of "Open…" are blocks |

### Status colors
| State | Hex | Chip bg / border |
|---|---|---|
| OK / success | `#1a7f37` | `#eefaf1` / `#b6e3c2` |
| Error / danger | `#c00` (delete btn `#c0392b`) | `#fdf0f0` / `#f2c2c2` (danger border `#e0b4b4`) |
| Warning / estimate `*` | `#9a6700` | `#fff8e8` / `#f0e0b0` |
| "● unsaved" | `#b45309` | — |
| Checking / pending | `#d0a000` | — |

### Canvas & exports (toSvg.ts + FabricStage.tsx — MUST stay identical in both)
| Thing | Values |
|---|---|
| Plate | fill `#fafafa`, stroke `#000` @ 0.8 |
| Equipment rect | fill `#fff`, stroke `#222` @ 0.4 (set members 0.3); on the canvas never thinner than 0.8 px |
| Uploaded-part linework | `svg_ref` embedded monochrome via `render/embedSvg.ts`: strokes/fills → `#111`, what has the colour of the ground (masks) → white, white on a dark ground (uploads before 2026-12-25) → white with a thin black outline; the canvas shows the same (`editor/partPicture.ts`) |
| Wire duct | fill `#eef3ff`, stroke `#3559b3` @ 0.4 |
| Text | `#111` canvas / black SVG; row dims `#333`; stopper labels (canvas) `#1a7f37`; a tag or name under 4 px is left out on the canvas |
| Can't be drawn (`model/marks.ts`) | 40 × 40 mm box, fill `#fdecec`, stroke and text `#c00000` @ 1.5 (`MARK_STYLE`) — never silent |
| Panel in its cabinet, mm on the paper (`render/cabinetPages.ts`, `model/cabinetSheet.ts`) | maker's lines `#111` @ 0.16, side view 0.12 · nuts `#6b7280` @ 0.18, dashes 0.5 / 0.32 (on the canvas 1.2 px, 2.5 / 2) · sizes @ 0.13, 3.2 em · titles 4.2 em bold · plate, ducts, parts as wide as at 1:5 on every scale |
| The cabinet on the screen, px at every zoom (`render/cabinetScreen.ts`, `editor/CabinetDrawing.tsx`) | maker's lines `#111` @ 1, side views 0.75, behind them white `#fff` · lines of the panel about 0.7 (`boldAt`) · sizes `#333` @ 0.8, 11.5 px · titles 12 px bold · the side that isn't printed at 35 % · what the mouse moves `#2f6fed` @ 1.5 |
| Parts on the doors (`render/doorDrawing.ts`, `model/doorLetters.ts`, `editor/DoorLayer.tsx`) | lines as those of the maker · letters under a part 2.8 em on the paper, the next line 1.2 em below · name plate: capitals 0.34 of its height, or 0.245 + 0.175, or 0.2 + 0.15 + 0.15, the first line bold · on the screen: chosen `#2f6fed` @ 2.5, lies on another one `#c00000`, guide lines `#e08600` |
| Fans and filters (`render/doorDrawing.ts`, `model/covers.ts`) | the cover from outside: 4 inch 150 × 150 mm, 6 inch 255 × 255 mm, corners of 6 mm; a filter has 7 slots, 0.8 of its width, 0.12 apart · the text above it, 2.8 em on the paper · colours as on the doors |
| Spec lines (`model/specLines.ts`, `editor/SpecLayer.tsx`) | on A3: 4.2 em, not bold, 6.4 mm from line to line, 12 mm between the two columns, a line at most 184 mm wide (else smaller letters), 6 mm of air to the views · one Thai letter, and all of them are in Tahoma (PDF: Sarabun), else Arial · on the screen 12 px, 18 px from line to line, frame `#2f6fed` @ 1.2, dashed 5-3 as long as there are none |
| Depth check, only on the screen (`render/depthDrawing.ts`, `model/depth.ts`) | 30 mm or more `#1a7f37` · less `#a86a00`, frame `#d99a00` · overlap `#c00000` · the plate `#2f6fed` · an estimate is dashed 5-3. Estimates: HMI, lamp, button and selector 60 mm behind the door, meter 62; fan 4 inch 120 × 120 × 38, 6 inch 172 × 172 × 51; filter 4 inch 124 × 124 × 24, 6 inch 224 × 224 × 25 |
| Overlap alert | stroke `#e00000`, fill `#fde2e2` |
| Too-tight alert | stroke `#e08600`, fill `#fff3e0` (snap guides also `#e08600`) |
| Marquee | L→R window: solid `#2f6fed`, fill `rgba(47,111,237,.08)` · R→L crossing: dashed `#1a7f37`, fill `rgba(26,127,55,.08)` |

### DXF export (dxf_build.py)
**Monochrome by design** — every layer ACI color **7** (white on CAD dark bg, black on paper).
Only `MISTAKE` (what can't be drawn) is red (ACI 1), and it exists only in a drawing that needs it.
Layers `PLATE / DUCT / EQUIP / TEXT / GROUND`; text style `ARIAL` (arial.ttf); blocks `EQ_<lib_key>`.
Frames of the windows in the tabs: layer `VIEWPORTS` (ACI 8, never printed). Texts with Thai letters: style `THAI` (tahoma.ttf). No `Layout1`.

**Panel in its cabinet (`dxf_in_cabinet.py`)**, always 1:1: also the layers `CABINET` and `NUTS` (ACI 8), line widths 0.09 to 0.18 mm,
the style `ARIAL_BOLD` (Thai: `THAI_BOLD`, tahomabd.ttf), the blocks `CABINET_FRONT / _INNER / _PLATE / _SIDE` (with two sides `_LEFT` and `_RIGHT`), `PANEL` (in `CABINET_PLATE`) and
`NUTS`. What is on the doors is in the block of its view: lines on the layer `DOOR_PARTS`, those of fans and filters on `SIDE_PARTS` (only if there are some), parts of the library as `EQ_<lib_key>`. 0, 0 is the lower left corner of the panel, the cabinet stands left of it. Tabs `CABINET`, `PANEL`, `BOM`.

### Typography (drawing text, mm — shared constants, keep the three renderers in sync)
**Height semantics differ by medium:** DXF TEXT height = **CAP height** (AutoCAD/GstarCAD TrueType
rule); SVG/PDF `font-size` = **EM size** (Arial caps ≈ 0.716 em). The SHEET spec (measured 1:1 from
the engineer's Template.dxf, 2026-07-20 — kept OUT of the public repo) is in **CAP heights**: the DXF
tabs use them natively, `sheet.ts` converts cap→em (`CAP_TO_EM`) for SVG. The BOM **table** spec stays
in EM terms and converts em→cap at its DXF call sites (`ARIAL_CAP_PER_EM`). Model-space heights
(below) are CAD-calibrated — no conversion.
**Thai text & symbols:** the page SVG is plain **Arial** throughout. Only the PDF export needs help: a
text with any character the built-in font can't print (Thai, Ω ≤ → …) is switched to the bundled
**Sarabun** (OFL, `web/src/assets/`, registered in `export/pdfFont.ts`) by `export/pdfText.ts`, which also
picks the Thai letter shapes and centres by Sarabun's own widths. So Latin-only PDFs embed no font.
Screen/PNG/SVG use the computer's own Thai font; the DXF stores UTF-8 and names Tahoma for these texts.
**Long texts in the title block** go on two lines or get smaller (`fitCell` in `sheet.ts`, `_fit_cell` in
`dxf_build.py`; both are tested with `model/fitCell.cases.json`); under 0.8 mm Validation says `TITLE_SMALL`.
**Vertical text** reads bottom-to-top (`VERTICAL_TEXT_DEG` in `toSvg.ts` + `dxf_build.py`), as on the
as-built sheets. **Centring:** write the baseline (`centredBaseline`), never a `*-baseline` attribute.
Arial everywhere. Part tags **3.5 mm** (`TAG_FONT_MM`), Terminal-blocks band **2.5 mm**
(`TAG_FONT_TERMINAL_MM`), gap above part **2.5 mm** (`TAG_GAP_MM`) — defined in `toSvg.ts`,
mirrored in `dxf_build.py`. **On paper (PDF/PNG) tags have a size of their own**, 0.8 mm of the sheet where
that fits (`TAG_MM` in `render/paperTags.ts`, RISK_REVIEW R6-15). Duct label = 0.6 × duct thickness. Row-dim text 16 mm. Stopper
labels 10 mm. Label-plate marker: fit-to-plate (`fitFontSize`, swapped axes for the 90° text).

---

## 2. Folder tree (tracked files; one line each)

```
cabinet-layout-generator-v2/
├─ CLAUDE.md · SKILL.md            the laws · the architecture (read these first)
├─ README.md · ROADMAP.md · CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · DEPLOY.md · RUNNING.md
├─ docs/
│  ├─ WORKFLOW.md                  how we work (process loop, doc map, commit style)
│  ├─ REFERENCE.md                 this file (palette · tree · stack)
│  ├─ RISK_REVIEW.md               ranked risks + why/how each fixed (Rounds 1–3, incl. VibeSec)
│  ├─ SECURITY_HARDENING.md        the security implementation plan (fail-closed · block-id · CSP)
│  ├─ PHASE2_SETUP.md              click-by-click provisioning (Supabase/Render/Cloudflare/share/audit)
│  ├─ planning/00–05 + README      as-built planning corpus
│  └─ showcase-*.svg               README artwork
├─ supabase/schema.sql             idempotent DB schema + RLS (allowlist·projects·revisions·folders·
│                                  library·cabinets·share_token+RPC·project_events) — re-run the WHOLE file on change
│  ├─ test_schema.sql              tries every access rule on an empty Postgres (CI)
│  ├─ test_update.sh               the new schema.sql over every older version of it, with a layout inside (CI)
│  └─ test_backup.sh               runs the script of the nightly backup on it, with more than 1,000 rows (CI)
├─ .github/workflows/              ci.yml (web checks + service harnesses + database rules) · keepalive.yml (Supabase
│                                  anti-pause) · backup.yml (nightly dump → private `backups` bucket)
├─ web/                            React 19 + Vite + TS, Fabric.js v7, Vitest
│  ├─ public/guide.html            in-app user guide  ·  public/_headers (CSP) · _redirects (SPA)
│  └─ src/
│     ├─ model/                    PURE core, no DOM/Fabric — every risky rule lives here, tested:
│     │   types · edit · geometry · rows · align · sets · insert · marquee · bom · validate ·
│     │   marks (the red boxes of what can't be drawn) · places (names people understand) ·
│     │   hint (what the mouse is on) ·
│     │   tags (the next one, ranges, used twice) · xlsx (the BOM for Excel) · xml ·
│     │   sheet (AMR title-block spec measured 1:1 from Template.dxf, mirrored in dxf_build.py) ·
│     │   bomsheet (BOM on sheets: wrap + paginate → PDF; mirrored in dxf_build.py BOM tab) ·
│     │   bundle (which uploaded DXFs a portable bundle needs) · filename (one rule for every download) ·
│     │   library (BANDS/byName) · resolve · factory · overlap · ductsnap ·
│     │   gap ("Gap before") · spot (a free place for a new part) · plate (size, ducts follow) ·
│     │   plateDims (that size beside the plate; mirrored in dxf_build.py) ·
│     │   history (undo) · numberRule · cabinet (what counts as one, its mistakes, which pictures are let in) ·
│     │   cabinetFinder (views, body, panel and nuts in a cabinet drawing) · cabinetLines (its lines: read, moved, mirrored, cut) ·
│     │   cabinetMarks (what a click or a box means) · cabinetEntry (names and sizes → a cabinet of the list) ·
│     │   cabinetList (series, search, order) · cabinetPanel (the panel in its cabinet: middle, nuts, too big) ·
│     │   cabinetOptions (side of the lock, handle, master key lock, limit switch, lamp) · cabinetSymbols (their lines) ·
│     │   cabinetSheet (the sheet with the cabinet: views, exact scale, places on the paper) ·
│     │   cabinetSides (the mirror image of a side, and where there is room on it) · covers (fans and filters: how many, where, what is wrong) ·
│     │   cabinetDepth (where the doors and the plate are in the side view) · depth (every part as a box: what faces what, how much air is between) ·
│     │   doorParts (HMI, lamps … on its doors: add, move, snap, what is wrong) · doorHoles (holes and glass that the maker drew) ·
│     │   specLines (text at the bottom right of that sheet; size and steel follow the cabinet) ·
│     │   cabinetBom (the cabinet in the parts list: what is counted, what people typed for it, what may be counted twice) ·
│     │   stock (wire ducts and DIN rails in the parts list, one line for each size) · cutting (how many to buy, and how to cut them) ·
│     │   rails (DIN rails: where they go, what people see of them, how they follow parts and ducts) · railShape (a rail as a band of 35 mm) ·
│     │   doorLetters (on a name plate, under a part) · hmi (operator panels and their sizes) · json (+ *.test.ts)
│     ├─ render/                   toSvg.ts THE renderer (preview = PDF/PNG/SVG) · page.ts paper fit +
│     │                            BOM pages · cabinetPages.ts (the panel in its cabinet, two sheets) · cabinetDxf.ts (the same for the DXF service:
│     │                            what is drawn where) · doorDrawing.ts (how parts on the doors, fans and filters look, for all of them) ·
│     │                            depthDrawing.ts (the boxes of the depth check, only for the screen) ·
│     │                            cabinetScreen.ts (the same views and both sides for the tab, arranged for the window) ·
│     │                            paperTags.ts (part tags on paper, readable) ·
│     │                            embedSvg.ts (part linework: define-once/<use>) · onlyDrawing.ts (what may be in it)
│     ├─ export/                   inBrowser (PDF/PNG/SVG via jsPDF/svg2pdf/canvas) · bundle (ZIP) · pdfFont + pdfText (Thai/symbols)
│     ├─ editor/                   StageTabs (Panel | Cabinet) · FabricStage (canvas view-binding) · CabinetStage with CabinetDrawing (the cabinet, inline SVG; the shared page has it too) ·
│     │                            partPicture (each part drawing once) ·
│     │                            useHistory (model/history in React) · zoom · fingers (two of them zoom) ·
│     │                            Toolbar + Menu (what has no room is a list) · LibrarySidebar, in the other tab with DoorLibrary ·
│     │                            PropertiesPanel, or CabinetPanel in the other tab (both with CabinetSection and IssueList) with DoorPartPanel ·
│     │                            useDoorParts (what is chosen on the doors and sides) · useDoors + DoorLayer (choose and drag it) · usePanel (draw the panel
│     │                            only when it changes) · fields + CustomPartFields + BadPart (rows of the right side) · PartSelect ·
│     │                            NumberInput + TextInput (count on Enter or leaving: useTyped) ·
│     │                            partFiles (upload queue, units) · Modal (every window is one) → Upload / EditPart / Insert / Plate / Bom /
│     │                            Revisions(+Activity) / Share / Welcome, and OpenDialog ·
│     │                            CabinetsModal with CabinetList (everybody chooses one) → for admins AddCabinetsModal (files) → CheckCabinetModal + CabinetPicture;
│     │                            the same list to choose from: NewProjectModal, ChooseCabinetModal · CabinetOptionsForm (its options, in CabinetPanel) · CoverForm (its fans and filters, below) ·
│     │                            SpecLinesForm (ten boxes for the spec lines; SpecLayer shows them in the drawing) ·
│     │                            DepthForm (the depth check, below that) · DepthField (how deep a part is, where it is uploaded or edited) ·
│     │                            ExportModal (panel only, or in its cabinet) · SheetChoice + useSheets (the two cards to choose from, also for a share link)
│     ├─ share/                    ShareViewer (anonymous read-only ?share=<token>) · DrawingViewport
│     │                            (full-window pan/zoom) · viewport (pure zoom/pan math, tested) · usePanZoom + ZoomButtons (also in the
│     │                            check window of a cabinet; usePanZoom in the tab Cabinet, too) · share.css
│     ├─ store/                    projectStore (cloud projects+folders+revisions+audit+share, stale-save CAS) ·
│     │                            useCloudProjects (open/save/dup/folders/history hook) · lastOpen (a refresh brings the layout back) ·
│     │                            libraryStore (shared parts, rowToItem) · sharedParts + useSharedParts (are they here?) ·
│     │                            draft + useDraft (safety copy) · localFile (JSON) · cabinetStore + usePictures (pictures of the cabinets, stored once) ·
│     │                            specLinesStore (the spec lines that the team saved for a series) ·
│     │                            backupStatus (backup heartbeat read + useBackupHealth hook) ·
│     │                            changed (did a write touch a row?) · allRows (lists over 1,000 rows) · testDb (small Supabase for the store tests)
│     ├─ auth/                     SignInGate · AuthProvider/Context · session (who may work here, tested) · auth.css
│     ├─ lib/                      supabaseClient (client + accessToken) · timeAgo · tabTitle · shareToken · finds (search) · why (errors in words for people) ·
│     │                            NoAnswer (the one message for "no answer", keeps trying) · inOrder ·
│     │                            backupHealth (admin backup-age chip logic, tested)
│     ├─ service/dxfClient.ts      the ONLY code that talks to the ezdxf service (export/upload/ping/fetchBlock)
│     └─ App.tsx + App.css         the shell (~500 lines: state + wiring; views extracted)
└─ service/                        FastAPI + ezdxf 1.4.4, deployed on Render
   ├─ gate.py                      in front of all endpoints: the sign-in and the size, before a body is read
   ├─ app.py                       /health {storage,auth,require_auth,access_list} · /upload (20MB, to_mm) · /export (JWT) · /block (bundle) ·
   │                               /cabinet (reads a cabinet drawing, one at a time, keeps nothing)
   ├─ dxf_build.py                 deterministic assembler — the ONE top-left↔bottom-left flip; AMR sheet + BOM tabs
   ├─ dxf_in_cabinet.py            the panel in its cabinet: draws what cabinetDxf.ts says, works nothing out
   ├─ dxf_upload.py                measure bbox + rail datum from DXF origin + SVG preview
   ├─ dxf_cabinet.py               a cabinet drawing as plain facts: path data, texts, dimensions
   ├─ store.py · auth.py           Storage block store (block-id validated) · JWT verify (HS256 + JWKS, fail-closed) + the access list
   ├─ test_build.py · test_auth.py · test_upload_rail.py · test_upload.py · test_block.py · test_cabinet.py ·
   │  test_gate.py · test_in_cabinet.py  harnesses — all run in CI; the last one with a request that the web wrote (render/cabinetDxf.example.json)
   └─ render.yaml · .env.example   (generated, untracked: _blocks/ · out_service.* · __pycache__)
```

---

## 3. Hosting / env map (all free-tier)

| Where | What | Env / secrets |
|---|---|---|
| **Cloudflare Pages** `cabinet-layout-generator-v2.pages.dev` | frontend (root `web`, `npm ci && npm run build` → `dist`) | `NODE_VERSION=22`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DXF_SERVICE_URL` |
| **Render** `cabinet-ezdxf-kndf.onrender.com` | ezdxf service (root `service`) | `ALLOWED_ORIGINS`, `REQUIRE_AUTH=1` (fail-closed), `SUPABASE_JWT_SECRET` ⚠, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` ⚠, `SUPABASE_BUCKET=equipment` |
| **Supabase** project `kfxhtqeooxvmikcgmfkc` | auth + DB (RLS) + Storage buckets `equipment`, `backups` (both private) | schema via `supabase/schema.sql` |
| **GitHub** `Taam4142/cabinet-layout-generator-v2` | repo (public) + Actions | secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` ⚠ |

⚠ `service_role` key = full DB access: **only** in Render env + GitHub Actions secrets. Never in
code, the frontend, or `web/.env` (anon key is the only browser-safe key). GitHub account was
renamed `Taamrock04` → `Taam4142`; Cloudflare/Render still deploy via the redirect — reconnect someday.

---

## 4. Hard conventions (the ones that bite — full text in CLAUDE.md/SKILL.md)

- **Units/origin:** model is real **mm**, origin **top-left**, +y down. DXF flips to bottom-left in
  **exactly one function** (`dxf_build._to_dxf`) — never scatter sign flips.
- **Three renderers must agree:** `toSvg.ts` (preview/PDF/PNG/SVG) · `FabricStage.tsx` (canvas) ·
  `dxf_build.py` (DXF). Every drawing change lands in all three; shared constants are mirrored
  TS↔Python with comments pointing at each other.
- **Model is the source of truth.** Fabric is view-only; exports never read the canvas.
- **Pure core, tested.** Anything risky (re-flow, pack, insert, bbox/rotation, BOM, marquee) is a
  pure function in `web/src/model/` with unit tests — no DOM.
- **Never invent data** (CLAUDE.md §0): unknown BOM fields render "-"; a size nobody confirmed
  (`model/confirm.ts`) is drawn **dashed** with a line under the plate in all three renderers, `*` in the
  BOM, and a Validation warning; a part that is missing or has no size gets a **red box** (`model/marks.ts`),
  a Validation error and its own line in the BOM. Such a layout still opens and saves.
- **Every part is a named block** `EQ_<lib_key>` in DXF (CAD "Count Block" / BOM-able).
- **Free + portable:** layouts are JSON, parts are raw DXF; local-only mode must keep working.
