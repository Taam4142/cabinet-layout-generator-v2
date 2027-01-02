<p align="center">
  <img src="web/public/favicon.svg" alt="" width="72" height="72"/>
</p>

<h1 align="center">Cabinet Layout Generator</h1>

<p align="center">
  <strong>Lay out a control-cabinet back-plate in the browser — and export a real DXF that opens clean in GstarCAD.</strong>
</p>

<p align="center">
  Panel-shop engineers draw the same cabinet back-plates by hand, over and over — every terminal, duct
  and clearance placed by eye in CAD. This tool lets you drag real DIN-rail parts onto a mounting plate,
  set spacing to the millimetre, put the plate into its cabinet, and generate fabrication-ready
  <b>DXF</b> · <b>PDF</b> · <b>PNG</b> · <b>SVG</b> with your company title block.
  <br/><em>You place. Deterministic code draws. You review in CAD.</em>
</p>

https://github.com/user-attachments/assets/bb68b439-7094-4dad-8d85-d54cbbb48df8

<p align="center">
  <sub><em>Intro, 30 seconds. The project, the cabinet and the brands in it are made up.</em></sub>
</p>

<p align="center">
  <img src="docs/showcase-layout.svg" alt="Example cabinet back-plate drawn by the tool" width="270"/>
  &nbsp;&nbsp;&nbsp;
  <img src="docs/showcase-page.svg" alt="The same layout exported to an A3 sheet with frame, title block and dimensions" width="520"/>
</p>

<p align="center">
  <sub><em>Left: the live editor drawing. Right: the same model on an A3 sheet with frame, title block and
  row dimensions — both from <b>one JSON model</b>, no redrawing.</em></sub>
</p>

<p align="center">
  <img src="docs/showcase-cabinet.svg" alt="The same plate inside its cabinet on an A3 sheet: the front with an operator panel, a meter and lamps, the open cabinet, and both sides with a filter and a fan" width="800"/>
</p>

<p align="center">
  <sub><em>The same plate in its cabinet: front, open, and both sides, at an exact scale. The cabinet is made up.</em></sub>
</p>

<p align="center">
  <img alt="React 19"    src="https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white">
  <img alt="TypeScript"  src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="Python"      src="https://img.shields.io/badge/Python-FastAPI%20%2B%20ezdxf-3776ab?logo=python&logoColor=white">
  <img alt="Supabase"    src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ecf8e?logo=supabase&logoColor=white">
  <img alt="Tests"       src="https://img.shields.io/badge/tests-1282%20%2B%208%20harnesses-2ea44f">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-blue">
</p>

<p align="center">
  <sub>The v2 (multi-user) repo. The frozen single-user v1 lives at
  <a href="https://github.com/Taamrock04/cabinet-layout-generator">Taamrock04/cabinet-layout-generator</a>.</sub>
</p>

---

## ⚡ Highlights

- 🚫 **Never guesses.** Every line, size and part is *exactly* your validated input — unknowns are flagged for confirmation, never silently filled.
- 🧩 **One model, three renderers that can't drift.** The canvas, the PDF/PNG/SVG exports, and the DXF all derive from a single JSON model — so what you see is what ships.
- 🚪 **The whole cabinet, not only the plate.** Choose a cabinet from your team's list, put an HMI, lamps, fans and a name plate on it, and get the cabinet and the panel on two sheets with an exact scale.
- 📐 **Real CAD output.** DXF with proper layers and a **named block per part** (CAD *Count Block*-able), plus plot-ready **"A3 SHEET"** and **"BOM"** layout tabs. Opens clean in **GstarCAD 2020**.
- 🏢 **Your title block, 1:1.** PDF/PNG drawing sheets reproduce the real shop template to the millimetre — and render **real device linework** from your uploaded DXFs, not bare rectangles. **Thai** titles supported.
- 👥 **Team-ready.** Cloud projects in shared folders, revision history, an audit trail, a shared parts catalog, and revocable read-only **share links**.
- 🆓 **Free & portable, every layer.** Layouts are JSON, equipment is raw DXF, hosting is all free-tier — nothing traps the engineer if a service changes.

---

## 🎯 The one rule

Most "AI CAD" tools guess. This one refuses to.

> **The tool never invents geometry, connectivity, or part data. It only structures and interprets your
> input. Deterministic code draws every line. A human reviews the result in CAD.**

A confidently-wrong terminal or clearance ships to a panel shop and costs real money — so unknown values
are **flagged for human confirmation, never filled in**. (AI is socketed but **off**; when enabled it may
only structure messy input into the validated schema — it never emits a coordinate.)

---

## 🧩 What you can do

**Place & arrange**
- Upload your own equipment DXFs into a **team-shared parts catalog** — measured on upload, DIN-rail datum read from the DXF origin, BOM fields captured, organised into shop categories.
- Resize equipment only by **typed millimetres**, never free-drag (a real panel part has one true size). Rotate 0/90/180/270° or arbitrary — spacing uses the rotated bounding box.
- **CAD-style selection:** marquee window/crossing sweeps (L→R / R→L), Shift-click, **Select row**, Ctrl+A — then nudge with arrow keys. Snap to the part's **DIN-rail line** with the 0.1 mm gap. Full undo/redo.

**Sets, ducts & accessories**
- **Add a set** — N identical parts, rail-aligned, **auto-numbered in place** (`B101…B112`) with optional **start/end caps** (end covers); explode later for singles. **⇤⇥ Insert beside** any part and the row **shifts open automatically**.
- **Wire ducts** snap **exactly onto any of the 4 plate borders**; row ducts **auto-span between the side ducts** (one-click **Fit width** re-spans).
- **DIN rails** come with the first part of a row, flat or upright, and move with it. The BOM says how many **wire ducts and rails** to buy, and how to cut them.
- **Label plates** lock to a stopper (move/rotate/delete as one, still count as two in the BOM). **Custom parts** — a blank device you size and name yourself, for anything without a CAD file yet.

**Rows & validation**
- Rows auto-detect between ducts, each **dimensioned in the right margin** (the plate's own size stands at the left and below); click a dimension to edit, **Pack** from the left duct, **center** devices vertically.
- Overlap, too-tight clearance and plate-overflow are **flagged with a human-readable message** — never auto-cropped or silently moved.

**Panel in cabinet**
- Choose a cabinet and the panel goes inside: front view, plate view and both sides, from the maker's own DXF.
- Put an HMI, lamps, buttons and meters on the doors, and fans and filters on the sides. What has no room turns red.
- Export the cabinet and the panel as one PDF or DXF, or share both with one link.

https://github.com/user-attachments/assets/dc03ff80-933b-418e-8064-f46cefd0374b

<p align="center">
  <sub><em>Panel in cabinet, 34 seconds. The project, the cabinet and the brands in it are made up.</em></sub>
</p>

**Export — all from the one model**
- **PDF / PNG** — real drawing sheets: frame, zone grid, and the company **title block matched 1:1** from the shop template (blank fields stay blank). The drawing fills the paper, so the sheet says NOT TO SCALE; to measure, use the DXF.
- **With a cabinet** you choose: *panel only*, or *panel in cabinet* — the cabinet first, then the panel alone, both at an exact scale (1:2 to 1:20), as PDF, PNG, SVG or one DXF in real size with the tabs **CABINET**, **PANEL** and **BOM**.
- **DXF** — layers `DUCT`/`DIN_RAIL`/`EQUIP`/`TEXT`/`GROUND`, 1:1 or 1:100, monochrome (only what can't be drawn is red, on `MISTAKE`); every part a named block `EQ_<key>`, plus the **"A3 SHEET"** and **"BOM"** paper-space tabs.
- **BOM** in shop format (ITEM NO. with `B101-B112` ranges · DESCRIPTION · MANUFACTURER · MODEL · QTY, plus manual rows), with the cabinet, everything on its doors, and how many wire ducts and DIN rails to buy — as an **Excel** file, **CSV**, a framed **PDF sheet**, and the DXF tab.

**Team & sharing**
- Email-allowlist sign-in; **cloud projects in shared folders** with "saved by who/when", a stale-save conflict guard, **revision history** (restore the last ~20), an **audit log**, crash-safe drafts, and nightly backups.
- A revocable read-only **share link** (view + PDF/PNG, no sign-in; of the panel, or of the panel in its cabinet) and a **portable bundle** ZIP (layout JSON + every referenced equipment DXF).
- **Degrades gracefully:** no cloud → local JSON save/open; no internet → the open layout stays, and you can start without the server; DXF service asleep → PDF/PNG/SVG still work.

---

## 🔭 How it works

One JSON model is the single source of truth. The canvas is only a view — every export re-renders from
the model, so what you see is what you get.

```mermaid
flowchart LR
  A["Library + your input"] --> M["JSON Layout Model<br/>(validated)"]
  M --> R["model → SVG renderer"]
  R --> P["Live preview"]
  R --> E1["PDF / PNG / SVG"]
  M --> D["ezdxf assembler"]
  D --> E2["DXF"]
  E1 --> H["Human review in CAD"]
  E2 --> H
```

- **One renderer** (`model → SVG`) feeds the live preview *and* the PDF/PNG/SVG exports — they can't drift. (On paper only the part tags get a size of their own, so that you can read them.)
- **One coordinate transform** flips the editor's top-left origin to DXF's bottom-left, in a single place.
- **Pure, unit-tested core** — re-flow, packing, bbox/rotation math and the transform have no UI dependency (1282 web tests + 8 service harnesses in CI).

---

## 🚀 Quick start (local)

```bash
# 1) the editor — everything except DXF works with no backend
cd web
npm install
npm run dev            # → http://localhost:5180

# 2) optional: the DXF upload/export service (only needed for DXF)
cd service
python -m venv .venv
.venv\Scripts\activate          # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
uvicorn app:app --port 8000
```

With no Supabase env it runs in **local mode** (full editor + JSON save/open, no sign-in). Full local
setup: **[RUNNING.md](RUNNING.md)** · deploy (Cloudflare Pages + Render + Supabase):
**[DEPLOY.md](DEPLOY.md)** + **[docs/PHASE2_SETUP.md](docs/PHASE2_SETUP.md)**.

> **New to the editor?** Click **? Guide** in the toolbar (or open `/guide.html`) for an illustrated
> walkthrough of every feature.

---

## 🛠 Tech stack

- ⚛️ **Editor** — React 19 + Vite + TypeScript, Fabric.js v7 canvas; Vitest for the pure model/render core.
- 🐍 **DXF service** — Python + FastAPI + ezdxf 1.4.4; stateless (`upload · export · block · health`), JWT-guarded and **fail-closed**.
- 🗄️ **Cloud** — Supabase (auth + Postgres/RLS + Storage) · Cloudflare Pages (frontend) · Render (service) — all free-tier.
- 🧱 **Free & portable** — layouts persist as JSON, equipment as raw DXF; anti-lock-in on every layer.

## 🗂 Project layout

```
web/        React (Vite) editor — the model, validation, the model→SVG renderer, the canvas UI
  src/model/    types, geometry, validate, rows, sets, insert, marquee, bom, sheet, bomsheet,
                bundle, cabinet*, doorParts, covers, depth…  (pure, unit-tested)
  src/render/   toSvg + page/BOM-sheet composers + embedSvg (real part linework) — THE single renderer
  src/editor/   Fabric.js canvas binding + Toolbar / LibrarySidebar / PropertiesPanel / dialogs
  src/store/    cloud projects (folders/revisions/audit) · useCloudProjects hook · shared library · drafts · local JSON
  src/share/    read-only share-link viewer (?share=<token>)
service/    Python ezdxf service — upload (measure+retain) · export (assemble .dxf) · block (bundle) · health
supabase/   schema.sql — idempotent DB schema + RLS (allowlist, projects, revisions, folders, library,
            cabinets, share tokens, audit events) · test_schema.sql — tries every access rule on an empty Postgres
docs/       WORKFLOW · REFERENCE (palette/tree/stack) · RISK_REVIEW · SECURITY_HARDENING · PHASE2_SETUP · planning
```

## 📦 Project status

**All phases shipped and in real use**, deployed on **Cloudflare Pages + Render + Supabase** (free-tier)
and security-reviewed (8.2/10 in July 2026, its main findings are fixed since). The AI socket stays off. Remaining backlog: custom domain +
OAuth hardening (waits on the final domain).

Docs: [PHASE2_SETUP](docs/PHASE2_SETUP.md) (provisioning) · [DEPLOY](DEPLOY.md) · [SECURITY_HARDENING](docs/SECURITY_HARDENING.md) · [WORKFLOW](docs/WORKFLOW.md) · [ROADMAP](ROADMAP.md) · [CHANGELOG](CHANGELOG.md).
