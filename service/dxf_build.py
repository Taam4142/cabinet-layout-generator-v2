"""DXF assembler: (layout model + library) -> ezdxf Document.

This is the deterministic export engine (SKILL.md §3.3 / §6, CLAUDE.md §0/§2/§4).
It NEVER invents geometry — it places exactly what the validated model says.

Conventions honoured here:
  - Editor coords are top-left, +y DOWN, mm. DXF is bottom-left, +y UP.
    The flip happens in ONE function: `_to_dxf`. (CLAUDE.md §4) Angles flip with the
    axis (editor turns clockwise, DXF counter-clockwise) — also once: `_dxf_angle`.
  - Layers: PLATE / DUCT / EQUIP / TEXT / GROUND.
  - Text style "ARIAL" (TrueType arial.ttf) — matches the engineer's GstarCAD text. Texts with Thai letters: "THAI".
  - Scale: 1:1 (factor 1.0) or 1:100 (factor 0.01). Geometry is multiplied by the
    factor. (Dimension entities that must read the REAL value are a later feature;
    no dimensions are emitted yet, so the rule does not yet apply — see TODO.)
  - Uploaded `dxf` parts are re-embedded as INSERTs with the rotated-anchor offset
    computed so the rotated footprint's top-left lands exactly where placed
    (the wrinkle the Step-0 spike surfaced).
"""
from __future__ import annotations

import math
import re
import unicodedata
from typing import Any

import ezdxf
from ezdxf import bbox
from ezdxf.addons.importer import IMPORT_ENTITIES, Importer
from ezdxf.protocols import SupportsVirtualEntities, virtual_entities

import store

# All layers use ACI colour 7 (white/black): it shows white on GstarCAD's dark
# modelspace and prints BLACK on white paper / PDF. Layer NAMES are kept so the
# engineer can still select/toggle by layer; only the colour is unified.
MONO = 7
LAYERS = {
    "PLATE": MONO,
    "DUCT": MONO,
    "EQUIP": MONO,
    "TEXT": MONO,
    "GROUND": MONO,
    "SHEET": MONO,  # paper-space frame + title block
}
# red boxes in place of what can't be drawn; the layer exists only in a drawing that has some
MISTAKE_LAYER, RED = "MISTAKE", 1
# The same for this one: what people see of the DIN rails. web/src/service/dxfClient.ts looks for the name: a service from before leaves them out
RAIL = "DIN_RAIL"
GREY = 8
# Arial has no Thai letters, and a program that doesn't look for another font shows boxes. Tahoma is on every Windows.
TEXT_STYLE, BOLD, THAI, THAI_BOLD = "ARIAL", "ARIAL_BOLD", "THAI", "THAI_BOLD"
FONTS = {TEXT_STYLE: "arial.ttf", BOLD: "arialbd.ttf", THAI: "tahoma.ttf", THAI_BOLD: "tahomabd.ttf"}

# ── drawing-sheet template (paper mm) — MUST match web/src/model/sheet.ts ──
# Measured 1:1 from the engineer's real Template.dxf (2026-07-20), normalized to
# A3 landscape. All text heights are CAD CAP heights (DXF's native unit) and are
# used directly here; the web renderer converts them to em for SVG.
SHEET_MARGIN_X = 4.99    # inner frame offset from the paper edge (sides)
SHEET_MARGIN_TOP = 4.83  # inner frame offset from the paper top
SHEET_BAND_MM = 28.51    # title band below the inner frame, down to the paper edge
SHEET_PAD_MM = 10.0      # min gap between the drawing and the frame/band (≥10mm)
SHEET_COL_TICKS = [42.8, 84.6, 126.4, 168.2, 210.0, 251.8, 293.6, 335.4, 377.2]
SHEET_ROW_TICKS = [49.15, 93.36, 137.57, 181.78, 225.99]
SHEET_ZONE_H = 2.56
# title band (A3 y coords): tables/cells as measured
BAND_Y = 268.49
REF_SPLIT, REF_X2 = 42.79, 111.29
REMARK_X1 = 111.29
REV_COLS = [187.09, 192.5, 202.86, 258.34, 263.87, 269.4, 274.93, 283.27]
BAND_ROW_YS = [272.48, 275.94, 279.4, 282.86, 286.31, 289.77, 293.22]
DESIGNER_X1, DESIGNER_X2, DESIGNER_Y2 = 283.27, 343.99, 288.57
CLIENT_SPLIT_Y = 278.62
STRIP_Y1, STRIP_LABEL_Y = 288.57, 291.03
STRIP_COLS = [283.27, 313.63, 343.99, 395.82, 413.09, 420.0]
H_LABEL, H_REVVAL, H_TITLE, H_TITLE2, H_CELLVAL, H_SHEETVAL, H_REMARK = 1.28, 1.02, 1.88, 1.65, 2.13, 1.88, 2.0
# standard plot scales 1:N — the smallest N that fits the draw area is chosen
STD_SCALES = [1, 2, 2.5, 5, 10, 15, 20, 25, 50, 100]

# ── BOM drawing sheet (paper mm) — MUST match web/src/model/bomsheet.ts ──
# The BOM aggregation lives in the tested TS core (buildBom); the frontend sends the
# already-collapsed rows in the export payload. Here we only lay them out on the AMR
# sheet, mirroring bomsheet.ts arithmetic exactly.
BOM_TABLE_W_FRAC = 0.65                        # centred table, ~0.65 of the draw area
BOM_COL_F = [0.13, 0.57, 0.12, 0.12, 0.06]     # ITEM · DESCRIPTION · MFR · MODEL · QTY
BOM_COL_HEAD = ["ITEM NO.", "DESCRIPTION", "MANUFACTURER", "MODEL", "QTY"]
BOM_COL_CENTER = [True, False, False, False, True]
BOM_FONT = 2.0                                 # small, matching the engineer's real sheet
BOM_LINE_H = 3.3
BOM_HEAD_H = 7.0
BOM_HEAD_FONT = 2.4
BOM_HEADING = "BILL OF MATERIALS"
# char-width estimate (× font mm) for wrapping — 0.68 (wider than the 0.62 used for
# part tags) because the all-caps descriptions run wider in true Arial.
BOM_CHAR_W = 0.68

# DXF TEXT height means CAP height in AutoCAD/GstarCAD for TrueType fonts, while the
# web renderer's SVG font-size means EM size (Arial caps ≈ 0.72 em). The sheet specs
# (sheet.ts / bomsheet.ts) are calibrated in EM terms against the real template, so
# paper-space text heights convert HERE, in one place — without this the same nominal
# height renders ~1.4x larger/wider in CAD and long BOM lines overflow their column
# (the GstarCAD overlap bug, 2026-07-09). Model space is untouched: its tag/label
# heights were calibrated directly against the engineer's CAD shop drawings.
ARIAL_CAP_PER_EM = 0.716


def _bom_dash(s: object) -> str:
    """'-' for an empty/blank cell (never invent); otherwise the value."""
    return str(s) if (s is not None and str(s).strip()) else "-"


def _width_em(text: str) -> float:
    """About how wide a text prints, in em. MUST match widthEm in web/src/model/sheet.ts."""
    def one(c: str) -> float:
        if unicodedata.category(c).startswith("M"):
            return 0.0  # marks above and below a letter (Thai)
        if c >= "\u2e80":
            return 1.0
        if c in " .,:;'|!()[]{}/\\-Iijlftr":
            return 0.34
        if c in "MW@%mw\u2014":
            return 0.95
        return 0.74 if "A" <= c <= "Z" or c == "&" else 0.6
    return sum(map(one, text))


def _fit_cell(s: str, width: float, h: float, two_lines: bool = False) -> tuple[list[str], float]:
    """A text for a cell of the title block: its lines, and how high its letters can be.
    MUST match fitCell in web/src/model/sheet.ts."""
    def longest(lines: list[str]) -> float:
        return max(map(_width_em, lines))
    room = 0.94 * width * ARIAL_CAP_PER_EM / h  # em
    lines = [s]
    if two_lines and _width_em(s) > room:
        words = s.split()
        for i in range(1, len(words)):
            two = [" ".join(words[:i]), " ".join(words[i:])]
            if longest(two) < longest(lines):
                lines = two
    widest = longest(lines)
    return lines, h * min(1.0, room / widest) if widest else h


def _wrap_cell(s: str, max_w: float, font: float = BOM_FONT) -> list[str]:
    """Greedy word-wrap to lines that fit `max_w` mm at `font` mm (BOM_CHAR_W·h per
    glyph) — mirrors wrapCell() in web/src/model/bomsheet.ts."""
    max_chars = max(4, int((max_w - 3) / (BOM_CHAR_W * font)))
    words = s.split()
    if not words:
        return [s]
    lines: list[str] = []
    cur = ""
    for w in words:
        cand = f"{cur} {w}" if cur else w
        if len(cand) <= max_chars:
            cur = cand
            continue
        if cur:
            lines.append(cur)
        rest = w  # hard-break a single overlong word (long tag runs)
        while len(rest) > max_chars:
            lines.append(rest[:max_chars])
            rest = rest[max_chars:]
        cur = rest
    if cur:
        lines.append(cur)
    return lines

# Part-tag text heights (mm) — small + horizontal, matching the shop drawings. Fixed
# per category; the Terminal-blocks category is smaller so a 2-digit number fits
# centered over a ~5mm terminal. MUST match web/src/render/toSvg.ts.
TAG_FONT_MM = 3.5
TAG_FONT_TERMINAL_MM = 2.5
TERMINAL_BAND = 4  # BANDS: 4 = "Terminal blocks"
TAG_GAP_MM = 2.5
# Vertical text (side ducts, marker plates) reads BOTTOM-TO-TOP, like every vertical text
# on the engineer's as-built sheets. An EDITOR angle: -90 = a quarter turn counter-
# clockwise. MUST match VERTICAL_TEXT_DEG in web/src/render/toSvg.ts.
VERTICAL_TEXT_DEG = -90
# Free labels: dx/dy is the label's TOP-LEFT corner — where it was dropped on the canvas,
# whose baseline sits 0.879 em below the top. MUST match web/src/render/toSvg.ts.
LABEL_FONT_MM = 10.0
LABEL_BASELINE_MM = 8.79
# Parts whose size nobody confirmed (library `confirm`) are drawn dashed, and a line under
# the plate says so — only when there is such a part. MUST match web/src/render/toSvg.ts.
UNCONFIRMED_NOTE = "DASHED = SIZE NOT CONFIRMED"
UNCONFIRMED_DASH_MM, UNCONFIRMED_GAP_MM = 8.0, 5.0
NOTE_MARGIN_MM = 30.0
# The room for the size of the plate: its height at the left, its width below. SAME as web/src/model/plateDims.ts.
PLATE_DIMS_LEFT_MM, PLATE_DIMS_BELOW_MM = 46.0, 30.0
# How much of the empty SHEET_PAD_MM around the drawing area they may use, so that no plate gets a smaller scale for them.
PLATE_DIMS_PAD_MM = 8.0


def _num(v: object) -> str:
    """Format a dimension without a trailing '.0' (e.g. 40.0 -> '40')."""
    f = float(v)
    return str(int(f)) if f.is_integer() else str(f)


def _step_tag(start: str, n: int) -> str:
    """Step an auto-tag like "B101"/"RM1" by n, keeping the prefix + zero-pad width.
    Mirrors stepTag() in web/src/model/edit.ts so a set's in-place numbers match the
    tags an explode would bake in."""
    m = re.match(r"^(.*?)(\d+)$", start)
    if not m:
        return start if n == 0 else f"{start}{n}"
    prefix, num = m.group(1), m.group(2)
    return f"{prefix}{int(num) + n:0{len(num)}d}"


def _width_fit(text: str, w: float, fill: float) -> float:
    """The height at which `text` spans `fill` of `w` mm — the web's estimate (0.62 em per
    letter), converted because a DXF height is the CAP height. Used as it was, fitted text
    came out 1.4x too wide: terminal numbers ran into each other, long names left their box."""
    return ARIAL_CAP_PER_EM * (fill * w) / (max(1, len(text)) * 0.62)


def _fit_font(text: str, w: float, h: float) -> float:
    """Font height (mm) so `text` fits centered in a w x h box without overflowing.
    Matches the web renderer's fitFontSize: never wider than on screen."""
    return max(2.5 * ARIAL_CAP_PER_EM, min(_width_fit(text, w, 0.85), 0.45 * h, 10.0))


def _tag_font(tag: str, part_w: float, band: object) -> float:
    """Height of the tag above a part: the category's shop-drawing height, shrunk so it
    stays over its own part (mirrors partTag in web/src/render/toSvg.ts)."""
    cap = TAG_FONT_TERMINAL_MM if band == TERMINAL_BAND else TAG_FONT_MM
    return max(1.5 * ARIAL_CAP_PER_EM, min(cap, _width_fit(tag, part_w, 0.92)))


# --------------------------- geometry helpers ---------------------------

def _drawable(item: dict[str, Any] | None) -> bool:
    """In the library, with a size. Mirrors drawable() in web/src/model/resolve.ts; what isn't
    drawable arrives as a red box in `marks` instead."""
    return item is not None and float(item["width_mm"]) > 0 and float(item["height_mm"]) > 0


def rotated_footprint(w: float, h: float, rot_deg: float) -> tuple[float, float]:
    a = rot_deg % 360
    if a in (0, 180):
        return w, h
    if a in (90, 270):
        return h, w
    r = math.radians(a)
    c, s = abs(math.cos(r)), abs(math.sin(r))
    return w * c + h * s, w * s + h * c


def dashed_side(p: tuple[float, float], q: tuple[float, float], size: float = 1.0) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    """The dashes along one side, as real lines, with a dash at both ends so corners stay
    closed. Not a CAD linetype: those stretch with LTSCALE, the viewport and the insert
    scale, so an unconfirmed part could look solid on one sheet and dotted on the next."""
    length = math.dist(p, q)
    if length <= 0:
        return []
    gap = UNCONFIRMED_GAP_MM * size
    n = max(1, round((length + gap) / (UNCONFIRMED_DASH_MM * size + gap)))
    dash = (length - (n - 1) * gap) / n

    def at(d: float) -> tuple[float, float]:
        return (p[0] + (q[0] - p[0]) * d / length, p[1] + (q[1] - p[1]) * d / length)

    starts = [i * (dash + gap) for i in range(n)]
    return [(at(s), at(s + dash)) for s in starts]


def rotate_point(x: float, y: float, rot_deg: float) -> tuple[float, float]:
    r = math.radians(rot_deg % 360)
    cs, sn = math.cos(r), math.sin(r)
    return (x * cs - y * sn, x * sn + y * cs)


def insert_point_for(part_w: float, part_h: float, rot_deg: float,
                     dxf_ll_x: float, dxf_ll_y: float) -> tuple[float, float]:
    """Insert point so a block (local origin at part lower-left) rotated by
    rot_deg has its rotated bbox lower-left at (dxf_ll_x, dxf_ll_y) in DXF space.

    Rotation is about the insert point; we offset the insert point by the
    rotated part's local bbox-min so placement is exact for any angle.
    """
    corners = [(0, 0), (part_w, 0), (part_w, part_h), (0, part_h)]
    rc = [rotate_point(cx, cy, rot_deg) for cx, cy in corners]
    rminx = min(p[0] for p in rc)
    rminy = min(p[1] for p in rc)
    return (dxf_ll_x - rminx, dxf_ll_y - rminy)


# --------------------------- the assembler ---------------------------

class _Importer(Importer):
    """Without this, masks (WIPEOUT) and what is made of other things (double lines, leaders,
    tables) would be missing in the DXF without a word: ezdxf's importer passes over them."""

    def import_entity(self, entity: Any, target_layout: Any = None) -> None:
        if entity.dxftype() == "WIPEOUT":
            target_layout.add_wipeout(entity.boundary_path_wcs())
        elif entity.dxftype() not in IMPORT_ENTITIES and isinstance(entity, SupportsVirtualEntities):
            self.import_entities(virtual_entities(entity), target_layout)
        else:
            super().import_entity(entity, target_layout)


class DxfAssembler:
    def __init__(self, model: dict[str, Any], library: dict[str, Any], scale: float = 1.0,
                 bom: list[dict[str, Any]] | None = None, marks: list[dict[str, Any]] | None = None,
                 rails: str | None = None, beside: list[str] | None = None):
        self.model = model
        self.library = library
        self.scale = scale
        # BOM rows are computed by the TS core (buildBom) and sent in the payload —
        # never re-aggregated here (single source of truth). None → no BOM tab.
        self.bom = bom or []
        # the same goes for the red boxes of what can't be drawn (web/src/model/marks.ts)
        self.marks = marks or []
        # and for the DIN rails, and which tags stand at the left of their parts (web/src/model/rails.ts)
        self.rails = rails or ""
        self.beside = set(beside or [])
        self.plate_h = float(model["plate"]["height_mm"])
        placed = [e.get("lib_key") for e in model.get("elements", [])]
        for g in model.get("groups", []):
            placed += [g.get("lib_key"), g.get("cap_start_key"), g.get("cap_end_key")]
        self.has_unconfirmed = any((library.get(k) or {}).get("confirm") for k in placed if k)
        # what is different when the panel is drawn in its cabinet (dxf_in_cabinet.py)
        self.size, self.dash = 1.0, 1.0  # of the sizes beside the plate, and of the dashes
        self.note = UNCONFIRMED_NOTE if self.has_unconfirmed else ""
        self.tags = True
        self.covered: list[dict[str, float]] = []  # by something in front: a duct has no text there
        self.doc = ezdxf.new("R2018", setup=True)
        self.doc.units = ezdxf.units.MM
        for name, color in LAYERS.items():
            if name not in self.doc.layers:
                self.doc.layers.add(name, color=color)
        if self.rails:
            self.doc.layers.add(RAIL, color=MONO)
        if TEXT_STYLE not in self.doc.styles:
            self.doc.styles.add(TEXT_STYLE, font=FONTS[TEXT_STYLE])
        self.doc.layers.add("VIEWPORTS", color=GREY, plot=False)  # the frames of the windows in the tabs: seen, never printed
        self.msp = self.doc.modelspace()
        self._imported_blocks: dict[str, str] = {}  # lib_key -> block name

    # the ONE place the top-left -> bottom-left flip + scale happens
    def _to_dxf(self, x_mm: float, y_top_mm: float) -> tuple[float, float]:
        return (x_mm * self.scale, (self.plate_h - y_top_mm) * self.scale)

    # the ONE place an angle changes hands: with +y down a positive angle turns
    # CLOCKWISE (canvas, SVG, PDF); with +y up the same number turns the other way.
    # Passing it through unchanged put every part turned 90°/270° upside down.
    @staticmethod
    def _dxf_angle(editor_deg: float) -> float:
        return -editor_deg % 360

    def _s(self, v: float) -> float:
        return v * self.scale

    def _rect(self, x_top_left: float, y_top: float, w: float, h: float, layer: str) -> None:
        # editor top-left rect -> four DXF corners (flip via lower-left)
        x0, y0 = self._to_dxf(x_top_left, y_top + h)  # lower-left
        x1, y1 = x0 + self._s(w), y0 + self._s(h)
        self.msp.add_lwpolyline(
            [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)],
            dxfattribs={"layer": layer},
        )

    def _style(self, text: str, bold: bool = False, thai: bool = False) -> str:
        thai = thai or bool(re.search("[\u0e00-\u0e7f]", text))
        name = (THAI_BOLD if bold else THAI) if thai else BOLD if bold else TEXT_STYLE
        if name not in self.doc.styles:
            self.doc.styles.add(name, font=FONTS[name])
        return name

    def _text(self, s: str, cx_mm: float, cy_top_mm: float, height_mm: float,
              rot_deg: float = 0, layer: str = "TEXT",
              align: ezdxf.enums.TextEntityAlignment = ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER,
              bold: bool = False, thai: bool = False) -> None:
        """Text at an EDITOR position and angle (clockwise, like everything the model holds). `thai`: it stands beside Thai lines, so it
        has their font, too."""
        x, y = self._to_dxf(cx_mm, cy_top_mm)
        t = self.msp.add_text(
            s, dxfattribs={"layer": layer, "height": self._s(height_mm),
                           "style": self._style(s, bold, thai), "rotation": self._dxf_angle(rot_deg)},
        )
        t.set_placement((x, y), align=align)

    def _line(self, x1: float, y1: float, x2: float, y2: float, layer: str = "TEXT") -> None:
        a = self._to_dxf(x1, y1)
        b = self._to_dxf(x2, y2)
        self.msp.add_line(a, b, dxfattribs={"layer": layer})

    def _lines(self, lines: str, layer: str) -> None:
        """Lines as the web keeps them (dxf_cabinet.py writes them), as what they are in CAD: a line, a circle or a polyline."""
        if not re.fullmatch(r"[MLAZ\d\s.-]*", lines):
            raise ValueError("lines that nobody can read")
        attribs = {"layer": layer}
        for one in re.findall(r"M[^M]+", lines):
            words = re.findall(r"[MLAZ]|-?[\d.]+", one)
            points: list[list[float]] = []  # x, y, and how much the line bends from there (DXF: "bulge")
            radii: list[float] = []
            closed, i = False, 0
            while i < len(words):
                if words[i] == "Z":
                    closed, i = True, i + 1
                    continue
                bend = words[i] == "A"  # A radius radius 0 0 clockwise x y
                r, clockwise = (self._s(float(words[i + 1])), words[i + 5] == "1") if bend else (0.0, False)
                i += 6 if bend else 1
                x, y = self._to_dxf(float(words[i]), float(words[i + 1]))
                i += 2
                if points:
                    far = math.dist(points[-1][:2], (x, y))
                    if not far:
                        continue
                    points[-1][2] = math.tan(math.asin(min(1.0, far / (2 * r))) / 2) * (-1 if clockwise else 1) if r else 0.0
                    radii.append(r)
                points.append([x, y, 0.0])
            if closed and len(points) > 2 and points[0][:2] == points[-1][:2]:
                points.pop()
            r, middle = radii[0] if radii else 0.0, (sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))
            if closed and r and radii == [r] * 4 and all(abs(math.dist(p[:2], middle) - r) < 0.02 for p in points):
                self.msp.add_circle(middle, r, dxfattribs=attribs)  # four quarters: the web has no other circles
            elif len(points) == 2 and not points[0][2] and not closed:
                self.msp.add_line(points[0][:2], points[1][:2], dxfattribs=attribs)
            elif len(points) > 1:
                self.msp.add_lwpolyline(points, format="xyb", close=closed, dxfattribs=attribs)

    # ----- row dimensions (right margin) -----

    def _row_dims(self) -> None:
        ducts = self.model.get("ducts", [])
        horiz = sorted(
            [d for d in ducts if float(d.get("rot_deg", 0)) % 180 == 0],
            key=lambda d: float(d["y_mm"]),
        )
        if len(horiz) < 2:
            return
        W, k = float(self.model["plate"]["width_mm"]), self.size
        dim_x = W + 40 * k
        ml = ezdxf.enums.TextEntityAlignment.MIDDLE_LEFT
        for a, b in zip(horiz, horiz[1:]):
            top_y = float(a["y_mm"]) + float(a["width_mm"])
            bottom_y = float(b["y_mm"])
            value = round(bottom_y - top_y, 1)
            self._line(W, top_y, dim_x + 8 * k, top_y)      # extension lines
            self._line(W, bottom_y, dim_x + 8 * k, bottom_y)
            self._line(dim_x, top_y, dim_x, bottom_y)        # dimension line
            for y in (top_y, bottom_y):
                self._line(dim_x - 3 * k, y + 3 * k, dim_x + 3 * k, y - 3 * k)  # ticks
            self._text(_num(value), dim_x + 12 * k, (top_y + bottom_y) / 2, 16 * k, align=ml)

    # ----- the size of the plate (left and below): web/src/model/plateDims.ts -----

    def _plate_dims(self) -> None:
        w, h, k = float(self.model["plate"]["width_mm"]), self.plate_h, self.size
        if w <= 0 or h <= 0:
            return
        on_line = ezdxf.enums.TextEntityAlignment.CENTER  # the number stands on this point, like in the SVG
        left, below = -24 * k, h + 24 * k
        for y in (0.0, h):
            self._line(0, y, left - 4 * k, y)                                # extension lines
            self._line(left - 3 * k, y + 3 * k, left + 3 * k, y - 3 * k)     # ticks
        self._line(left, 0, left, h)                                         # dimension line
        self._text(_num(round(h, 2)), left - 4 * k, h / 2, 16 * k, -90, align=on_line)
        for x in (0.0, w):
            self._line(x, h, x, below + 4 * k)
            self._line(x - 3 * k, below + 3 * k, x + 3 * k, below - 3 * k)
        self._line(0, below, w, below)
        self._text(_num(round(w, 2)), w / 2, below - 4 * k, 16 * k, align=on_line)

    # ----- parts -----

    def _import_block(self, lib_key: str, block_ref: str) -> str:
        if lib_key in self._imported_blocks:
            return self._imported_blocks[lib_key]
        src = ezdxf.readfile(str(store.path(block_ref)))
        ext = bbox.extents(src.modelspace(), fast=False)
        block_name = f"EQ_{lib_key}"
        block = self.doc.blocks.new(name=block_name)
        importer = _Importer(src, self.doc)
        for e in src.modelspace():
            importer.import_entity(e, block)
        importer.finalize()
        self._mono(block, set())
        # normalize base point to part lower-left so placement is predictable
        block.block.dxf.base_point = (ext.extmin.x, ext.extmin.y, 0)
        self._imported_blocks[lib_key] = block_name
        return block_name

    def _mono(self, block: Any, done: set[str]) -> None:
        """Force the re-embedded geometry to mono colour so it prints black too, also in the
        blocks inside it (a part that was converted to mm is one block)."""
        for ent in block:
            for e in (ent, *getattr(ent, "attribs", ())):
                try:
                    e.dxf.color = MONO
                    # an RGB colour would win over it. A white area covers something: it stays white, as in the PDF
                    if not (e.dxftype() in ("HATCH", "SOLID") and e.dxf.get("true_color") == 0xFFFFFF):
                        e.dxf.discard("true_color")
                except (AttributeError, ValueError):
                    pass
            if ent.dxftype() == "INSERT" and ent.dxf.name not in done:
                done.add(ent.dxf.name)
                self._mono(self.doc.blocks.get(ent.dxf.name) or (), done)

    def _unit_block(self, lib_key: str, w: float, h: float, dashed: bool = False) -> str:
        """A named block holding the part's rectangle at local origin (0,0)-(w,h)
        in real mm, so rect/symbol parts are countable INSERTs in CAD (BOM /
        'Count Block'), just like uploaded-DXF parts. Base point = lower-left.
        `dashed` = the size isn't confirmed."""
        cached = self._imported_blocks.get(lib_key)
        if cached:
            return cached
        name = f"EQ_{lib_key}"
        if name not in self.doc.blocks:
            blk = self.doc.blocks.new(name=name)
            corners = [(0, 0), (w, 0), (w, h), (0, h), (0, 0)]
            attribs = {"layer": "EQUIP", "color": MONO}
            if dashed:
                for p, q in zip(corners, corners[1:]):
                    for a, b in dashed_side(p, q, self.dash):
                        blk.add_line(a, b, dxfattribs=attribs)
            else:
                blk.add_lwpolyline(corners, dxfattribs=attribs)
            blk.block.dxf.base_point = (0, 0, 0)
        self._imported_blocks[lib_key] = name
        return name

    def _place_block(self, block_name: str, w: float, h: float,
                     x: float, y_top: float, rot: float) -> None:
        """Insert a block so its rotated footprint's top-left lands at (x, y_top)
        in editor coords. Same anchor math for uploaded-DXF and unit blocks."""
        fw, fh = rotated_footprint(w, h, rot)
        ll_x, ll_y = self._to_dxf(x, y_top + fh)  # footprint lower-left in DXF
        angle = self._dxf_angle(rot)
        ins_x, ins_y = insert_point_for(self._s(w), self._s(h), angle, ll_x, ll_y)
        self.msp.add_blockref(
            block_name, (ins_x, ins_y),
            dxfattribs={"layer": "EQUIP", "rotation": angle,
                        "xscale": self.scale, "yscale": self.scale},
        )

    def _has_label(self, el: dict[str, Any]) -> bool:
        """True if this element is a stopper carrying a coincident label plate (its
        pair-mate is a label_plate part) — its geometry should be masked so the
        marker reads."""
        pid = el.get("pair_id")
        if not pid:
            return False
        eid = el.get("id")
        for o in self.model.get("elements", []):
            if o.get("id") == eid or o.get("pair_id") != pid:
                continue
            oi = self.library.get(o.get("lib_key"))
            if oi and oi.get("label_plate"):
                return True
        return False

    def _wipeout(self, x: float, y_top: float, w: float, h: float, layer: str = "0") -> None:
        """A WIPEOUT over the footprint — masks whatever is drawn behind it (prints
        blank), so a labelled stopper reads cleanly. Drawn after the part's block and
        before the label, so the label stays on top."""
        x0, y0 = self._to_dxf(x, y_top + h)  # lower-left
        x1, y1 = x0 + self._s(w), y0 + self._s(h)
        wipeout = self.msp.add_wipeout([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
        wipeout.dxf.layer = layer  # ezdxf puts a new one on layer 0, whatever it is told

    def _place_element(self, el: dict[str, Any]) -> None:
        item = self.library.get(el["lib_key"])
        if not _drawable(item):
            return  # a red box takes its place; never invent
        w, h = float(item["width_mm"]), float(item["height_mm"])
        rot = float(el.get("rot_deg", 0))
        fw, fh = rotated_footprint(w, h, rot)
        x, y_top = float(el["x_mm"]), float(el["y_mm"])

        # every part is a named block (EQ_<lib_key>) so it is countable in CAD
        self._place_block(self._block_for(el["lib_key"], item), w, h, x, y_top, rot)
        # a labelled stopper: mask its geometry so the marker on the label reads
        if self._has_label(el):
            self._wipeout(x, y_top, fw, fh)

        tag = el.get("tag")
        if tag and self.tags:
            if item.get("label_plate"):
                # marker plate: tag centered + vertical, fit to the plate so a long
                # label stays inside it (length fits the height, glyph fits the width)
                self._text(tag, x + fw / 2, y_top + fh / 2,
                           _fit_font(tag, h, w), rot_deg=rot + VERTICAL_TEXT_DEG)
            else:
                # centered just above the part; small category font (Terminal blocks
                # smaller so 2 digits fit), shrunk to fit if it'd overflow. Never rotated.
                self._part_tag(tag, x, y_top, fw, fh, item.get("band"), el.get("id") in self.beside)
        # custom placeholder: model / part-no centered inside, auto-fit to the box
        name = item.get("name")
        if item.get("custom") and name:
            self._text(name, x + fw / 2, y_top + fh / 2, _fit_font(name, fw, fh))

    def _part_tag(self, tag: str, x: float, y_top: float, fw: float, fh: float, band: object, beside: bool) -> None:
        if beside:  # above it is the next part, so it stands at the left (tagBeside in web/src/render/toSvg.ts)
            cap = TAG_FONT_TERMINAL_MM if band == TERMINAL_BAND else TAG_FONT_MM
            self._text(tag, x - TAG_GAP_MM, y_top + fh / 2, max(1.5 * ARIAL_CAP_PER_EM, min(cap, 0.8 * fh)),
                       align=ezdxf.enums.TextEntityAlignment.MIDDLE_RIGHT)
            return
        self._text(tag, x + fw / 2, y_top - TAG_GAP_MM, _tag_font(tag, fw, band), align=ezdxf.enums.TextEntityAlignment.BOTTOM_CENTER)

    def _block_for(self, lib_key: str, item: dict[str, Any]) -> str:
        """The named block for a part — imported DXF geometry or a unit rect."""
        if item["source"] == "dxf" and item.get("block_ref"):
            return self._import_block(lib_key, item["block_ref"])
        return self._unit_block(lib_key, float(item["width_mm"]), float(item["height_mm"]), bool(item.get("confirm")))

    @staticmethod
    def _rail_off(item: dict[str, Any], rot: float) -> float:
        """Distance from the (rotated) footprint TOP to the DIN-rail line.
        Mirrors railOffsetWithinFootprint in web/src/model/align.ts."""
        w, h = float(item["width_mm"]), float(item["height_mm"])
        off = float(item.get("rail_offset_mm") or h / 2)
        a = rot % 360
        if a == 0:
            return off
        if a == 180:
            return h - off
        _fw, fh = rotated_footprint(w, h, rot)
        return fh / 2  # 90/270: rail concept doesn't rotate cleanly — use centre

    @staticmethod
    def _rail_across(item: dict[str, Any], rot: float) -> float:
        """The same for a part that is turned by 90 or 270°: from the LEFT of its footprint.
        Mirrors railAcross in web/src/model/align.ts."""
        h = float(item["height_mm"])
        off = float(item.get("rail_offset_mm") or h / 2)
        return off if rot % 360 == 270 else h - off

    def _place_group(self, g: dict[str, Any]) -> None:
        """A set: optional start cap, N members, optional end cap — laid out and
        rail-aligned exactly like web/src/model/sets.ts groupLayout()."""
        item = self.library.get(g["lib_key"])
        count = float(g["count"])
        if not _drawable(item) or count < 1 or not count.is_integer():
            return  # a red box takes its place
        w, h = float(item["width_mm"]), float(item["height_mm"])
        rot = float(g.get("rot_deg", 0))
        fw, _fh = rotated_footprint(w, h, rot)
        x = float(g["x_mm"])
        y_top = float(g["y_mm"])
        gap = float(g.get("internal_gap_mm", 0.1))
        if rot % 180 == 90:
            self._place_upright(g, item, int(count), rot, gap)
            return
        member_rail = self._rail_off(item, rot)
        rail_y = y_top + member_rail

        def place_cap(key: object) -> float:
            """Place a cap at the cursor (rail-aligned); returns its footprint width."""
            cap_item = self.library.get(key) if key else None
            if not _drawable(cap_item):
                return 0.0
            cw, ch = float(cap_item["width_mm"]), float(cap_item["height_mm"])
            cfw, _cfh = rotated_footprint(cw, ch, rot)
            cap_y = rail_y - self._rail_off(cap_item, rot)
            self._place_block(self._block_for(str(key), cap_item), cw, ch, x, cap_y, rot)
            return cfw

        cap_w = place_cap(g.get("cap_start_key"))
        if cap_w:
            x += cap_w + gap

        block_name = self._block_for(g["lib_key"], item)
        tag_start = g.get("tag_start")
        tag_step = int(g.get("tag_step", 1))
        for i in range(int(count)):
            self._place_block(block_name, w, h, x, y_top, rot)
            # auto-number each member in place (so a set is tagged without exploding)
            if tag_start and self.tags:
                self._part_tag(_step_tag(str(tag_start), i * tag_step), x, y_top, fw, _fh, item.get("band"), False)
            x += fw + gap

        place_cap(g.get("cap_end_key"))

    def _place_upright(self, g: dict[str, Any], item: dict[str, Any], count: int, rot: float, gap: float) -> None:
        """A set that is turned by 90 or 270°: one piece below the other on an upright rail, exactly like
        upright() in web/src/model/sets.ts."""
        rail_x = float(g["x_mm"]) + self._rail_across(item, rot)
        y = float(g["y_mm"])
        tag_start, tag_step = g.get("tag_start"), int(g.get("tag_step", 1))

        def put(key: object, part: dict[str, Any] | None, tag: str = "") -> None:
            nonlocal y
            if not _drawable(part):
                return
            w, h = float(part["width_mm"]), float(part["height_mm"])
            fw, fh = rotated_footprint(w, h, rot)
            x = rail_x - self._rail_across(part, rot)
            self._place_block(self._block_for(str(key), part), w, h, x, y, rot)
            if tag and self.tags:
                self._part_tag(tag, x, y, fw, fh, part.get("band"), g.get("id") in self.beside)
            y += fh + gap

        put(g.get("cap_start_key"), self.library.get(g.get("cap_start_key") or ""))
        for i in range(count):
            put(g["lib_key"], item, _step_tag(str(tag_start), i * tag_step) if tag_start else "")
        put(g.get("cap_end_key"), self.library.get(g.get("cap_end_key") or ""))

    def _place_duct(self, d: dict[str, Any]) -> None:
        if float(d["length_mm"]) <= 0 or float(d["width_mm"]) <= 0:
            return  # a red box takes its place
        horizontal = float(d.get("rot_deg", 0)) % 180 == 0
        w = float(d["length_mm"]) if horizontal else float(d["width_mm"])
        h = float(d["width_mm"]) if horizontal else float(d["length_mm"])
        self._rect(float(d["x_mm"]), float(d["y_mm"]), w, h, "DUCT")
        # label matches the as-builts: "WIRE DUCT 40X60 MM"; height ~60% of thickness, and less on a
        # short piece, so that it stays on it (ductText in web/src/model/places.ts)
        label = f"WIRE DUCT {_num(d['width_mm'])}X{_num(d['label_h_mm'])} MM"
        cx, cy = float(d["x_mm"]) + w / 2, float(d["y_mm"]) + h / 2
        high = min(float(d["width_mm"]) * 0.6, 0.96 * float(d["length_mm"]) * ARIAL_CAP_PER_EM / (0.62 * len(label)))
        long = 0.62 * len(label) * high / ARIAL_CAP_PER_EM
        dx, dy = (long / 2, high / 2) if horizontal else (high / 2, long / 2)
        if not any(c["x"] < cx + dx and c["x"] + c["w"] > cx - dx and c["y"] < cy + dy and c["y"] + c["h"] > cy - dy for c in self.covered):
            self._text(label, cx, cy, high, rot_deg=0 if horizontal else VERTICAL_TEXT_DEG)

    def _place_label(self, l: dict[str, Any]) -> None:
        kind, ref = l["anchor"].split(":")
        host = None
        if kind == "element":
            host = next((e for e in self.model["elements"] if e["id"] == ref), None)
        elif kind == "group":
            host = next((g for g in self.model["groups"] if g["id"] == ref), None)
        if host is None:
            return
        # (x, y) is the label's top-left corner; its text starts on the baseline below it,
        # and turns about the corner — exactly like the canvas
        x = float(host["x_mm"]) + float(l.get("dx_mm", 0))
        y = float(host["y_mm"]) + float(l.get("dy_mm", 0))
        rot = float(l.get("rot_deg", 0))
        r = math.radians(rot)
        self._text(l["text"], x - LABEL_BASELINE_MM * math.sin(r), y + LABEL_BASELINE_MM * math.cos(r),
                   LABEL_FONT_MM, rot_deg=rot, align=ezdxf.enums.TextEntityAlignment.LEFT)

    def _place_mark(self, m: dict[str, Any]) -> None:
        """A red box that says what can't be drawn here, over whatever is behind it — as on screen."""
        x, y, w, h = (float(m["box"][k]) for k in ("x", "y", "w", "h"))
        self._wipeout(x, y, w, h, MISTAKE_LAYER)
        self._rect(x, y, w, h, MISTAKE_LAYER)
        for t in m["texts"]:
            self._text(str(t["text"]), float(t["cx"]), float(t["cy"]), float(t["em"]) * ARIAL_CAP_PER_EM, layer=MISTAKE_LAYER)

    # ----- paper-space sheets (frame + zone grid + AMR title band + content) -----

    def _tab(self, name: str, paper_w: float = 420.0, paper_h: float = 297.0) -> Any:
        """An empty sheet. The first one takes the place of "Layout1", which every new DXF has."""
        if "Layout1" in self.doc.layouts:
            self.doc.layouts.rename("Layout1", name)
        layout = self.doc.layouts.get(name) if name in self.doc.layouts else self.doc.layouts.new(name)
        layout.page_setup(size=(int(paper_w), int(paper_h)), margins=(0, 0, 0, 0), units="mm")
        return layout

    def _show_all(self, areas: list[dict[str, float]]) -> None:
        """What people see first when they open the file: all of the drawing. Areas in mm of the editor."""
        left, top = min(a["x"] for a in areas), min(a["y"] for a in areas)
        right, bottom = max(a["x"] + a["w"] for a in areas), max(a["y"] + a["h"] for a in areas)
        self.doc.set_modelspace_vport(self._s(max(bottom - top, (right - left) / 1.6)), self._to_dxf((left + right) / 2, (top + bottom) / 2))

    @staticmethod
    def _draw_area(paper_w: float, paper_h: float) -> tuple[float, float, float, float]:
        """Usable draw area (x, y, w, h) in top-left mm: inside the inner frame
        (whose bottom IS the band top), with the ≥10mm pad. Matches page.ts
        drawAreaDims + sheet.ts (measured template, scaled proportionally)."""
        kx, ky = paper_w / 420.0, paper_h / 297.0
        x = SHEET_MARGIN_X * kx + SHEET_PAD_MM
        y = SHEET_MARGIN_TOP * ky + SHEET_PAD_MM
        w = paper_w - 2 * SHEET_MARGIN_X * kx - 2 * SHEET_PAD_MM
        h = paper_h - (SHEET_MARGIN_TOP + SHEET_BAND_MM) * ky - 2 * SHEET_PAD_MM
        return (x, y, w, h)

    def _sheet_chrome(self, layout: Any, paper_w: float, paper_h: float, scale_txt: str,
                      remark: str = "", sheet_no: str | None = None):
        """Draw the AMR frame + zone grid + bottom title band on `layout` at true
        paper mm (bottom-left, so top-left y flips through `fy`). Shared by the
        layout sheet and the BOM sheet(s) — mirrors web/src/model/sheet.ts. Returns
        (fy, line, text, center) so the caller can add a viewport or the BOM table.
        `sheet_no` None = what is typed for SHEET."""
        sh = {"layer": "SHEET"}

        def fy(y_top: float) -> float:
            return paper_h - y_top

        def line(x1: float, y1: float, x2: float, y2: float) -> None:
            layout.add_line((x1, fy(y1)), (x2, fy(y2)), dxfattribs=sh)

        def rect(x: float, y: float, w: float, h: float) -> None:
            line(x, y, x + w, y); line(x, y + h, x + w, y + h)
            line(x, y, x, y + h); line(x + w, y, x + w, y + h)

        kx, ky = paper_w / 420.0, paper_h / 297.0  # the measured template is A3

        def text(s: str, x: float, y_base: float, h: float, anchor: str) -> None:
            if not s:
                return
            align = (ezdxf.enums.TextEntityAlignment.BOTTOM_CENTER if anchor == "middle"
                     else ezdxf.enums.TextEntityAlignment.BOTTOM_LEFT)
            # h is a CAP height (the template's measured DXF unit) — used directly.
            t = layout.add_text(s, dxfattribs={"layer": "SHEET",
                                               "height": h,
                                               "style": self._style(s)})
            t.set_placement((x, fy(y_base)), align=align)

        # template-space helpers: coordinates in measured-A3 mm, scaled to the page
        def tline(x1: float, y1: float, x2: float, y2: float) -> None:
            line(x1 * kx, y1 * ky, x2 * kx, y2 * ky)

        def ttext(s: str, x: float, y_base: float, h: float, anchor: str) -> None:
            text(s, x * kx, y_base * ky, h * ky, anchor)

        def tlabel(x: float, y: float, s: str) -> None:  # box top-left corner label
            ttext(s, x + 0.6, y + 2.12, H_LABEL, "start")

        def tcenter(x1: float, x2: float, y_base: float, s: str, h: float) -> None:
            ttext(s, (x1 + x2) / 2, y_base, h, "middle")

        def tcell(x1: float, x2: float, y_base: float, s: str, h: float,
                  two: tuple[float, float] | None = None) -> None:
            """What people typed: never over the lines of its cell. `two` = the baselines
            of two lines, where there is room for them."""
            lines, h_fit = _fit_cell(s, x2 - x1, h, two is not None)
            for i, part in enumerate(lines):
                tcenter(x1, x2, two[i] if two and len(lines) > 1 else y_base, part, h_fit)

        # paper-space center-in-box (kept for the BOM table caller; h = CAP height)
        def center(x: float, y: float, w: float, h_box: float, s: str, h: float = 3.0) -> None:
            text(s, x + w / 2, y + h_box / 2 + h * 0.35, h, "middle")

        p = self.model.get("project", {})
        g = lambda k: str(p.get(k) or "")          # blank when unset (never invented)
        dash = lambda k: str(p.get(k) or "-")

        # ── paper edge + inner frame (band sits below the frame, to the edge) ──
        rect(0, 0, paper_w, paper_h)
        tline(SHEET_MARGIN_X, SHEET_MARGIN_TOP, 415.01, SHEET_MARGIN_TOP)
        tline(SHEET_MARGIN_X, BAND_Y, 415.01, BAND_Y)
        tline(SHEET_MARGIN_X, SHEET_MARGIN_TOP, SHEET_MARGIN_X, BAND_Y)
        tline(415.01, SHEET_MARGIN_TOP, 415.01, BAND_Y)

        # ── zone grid: numbers 1..10 top only; letters A..F on BOTH sides ─────
        for x in SHEET_COL_TICKS:
            tline(x, 0, x, SHEET_MARGIN_TOP)
        col_edges = [0.0, *SHEET_COL_TICKS, 420.0]
        for c in range(10):
            tcenter(col_edges[c], col_edges[c + 1], 3.72, str(c + 1), SHEET_ZONE_H)
        for y in SHEET_ROW_TICKS:
            tline(0, y, SHEET_MARGIN_X, y)
            tline(415.01, y, 420, y)
        row_edges = [SHEET_MARGIN_TOP, *SHEET_ROW_TICKS, BAND_Y]
        for r in range(6):
            y_base = (row_edges[r] + row_edges[r + 1]) / 2 + SHEET_ZONE_H * 0.45
            ttext(chr(65 + r), SHEET_MARGIN_X / 2, y_base, SHEET_ZONE_H, "middle")
            ttext(chr(65 + r), (415.01 + 420) / 2, y_base, SHEET_ZONE_H, "middle")

        # ── title band (full width, y BAND_Y → paper bottom) ──────────────────
        tline(0, BAND_Y, 420, BAND_Y)
        for x in [REF_SPLIT, REF_X2, *REV_COLS, DESIGNER_X2]:
            tline(x, BAND_Y, x, 297)
        # ref + rev tables share the 8 rows
        for y in BAND_ROW_YS:
            tline(0, y, REF_X2, y)
            tline(REV_COLS[0], y, REV_COLS[-1], y)
        tcenter(0, REF_SPLIT, 295.6, "REFERENCE DRAWING NO.", H_LABEL)
        tcenter(REF_SPLIT, REF_X2, 295.6, "DESCRIPTION", H_LABEL)
        tlabel(REMARK_X1, BAND_Y + 0.9, "REMARK")
        if remark:
            lines, h_fit = _fit_cell(remark, REV_COLS[0] - REMARK_X1 - 1.4, H_REMARK, True)
            for i, part in enumerate(lines):
                ttext(part, REMARK_X1 + 0.7, 279 + 4 * i, h_fit, "start")
        # revision table: headers on the bottom row; newest revision fills the row above
        rev_head = ["REV.", "DATE", "DESCRIPTION", "BY", "CHK", "ENG", "APPR"]
        rev_vals = [g("rev"), g("date"), g("rev_desc"), dash("by"), dash("chk"), dash("eng"), dash("appr")]
        for c in range(7):
            tcenter(REV_COLS[c], REV_COLS[c + 1], 295.56, rev_head[c], H_LABEL)
            if c == 2:  # description: left-aligned
                _, h_fit = _fit_cell(rev_vals[c], REV_COLS[c + 1] - REV_COLS[c] - 1.9, H_REVVAL)
                ttext(rev_vals[c], REV_COLS[c] + 1.9, 292.01, h_fit, "start")
            else:
                tcell(REV_COLS[c], REV_COLS[c + 1], 292.01, rev_vals[c], H_REVVAL)
        # designer / client / title
        tlabel(DESIGNER_X1, BAND_Y, "DESIGNER:")
        tcell(DESIGNER_X1, DESIGNER_X2, 280, g("designer"), H_TITLE2, (278.5, 281.5))
        tline(DESIGNER_X2, CLIENT_SPLIT_Y, 420, CLIENT_SPLIT_Y)
        tline(DESIGNER_X1, DESIGNER_Y2, 420, DESIGNER_Y2)
        tlabel(DESIGNER_X2, BAND_Y, "CLIENT:")
        tcell(DESIGNER_X2, 420, 275.5, g("client"), H_TITLE2, (274.1, 277.1))
        tlabel(DESIGNER_X2, CLIENT_SPLIT_Y, "TITLE:")
        tcell(DESIGNER_X2, 420, 282.94, g("name"), H_TITLE, None if g("title2").strip() else (283.5, 286.5))
        tcell(DESIGNER_X2, 420, 286.21, g("title2"), H_TITLE2)
        # bottom strip: SCALE · PROJECT NO. · DRAWING NO. · SHEET · REV.
        tline(STRIP_COLS[0], STRIP_LABEL_Y, 420, STRIP_LABEL_Y)
        strip_head = ["SCALE", "PROJECT NO.", "DRAWING NO.", "SHEET", "REV."]
        strip_vals = [scale_txt, g("project_no"), g("drawing_no"), g("sheet_no") if sheet_no is None else sheet_no, dash("rev")]
        strip_val_h = [H_CELLVAL, H_CELLVAL, H_CELLVAL, H_SHEETVAL, H_CELLVAL]
        for c in range(5):
            if c:
                tline(STRIP_COLS[c], STRIP_Y1, STRIP_COLS[c], 297)
            tcenter(STRIP_COLS[c], STRIP_COLS[c + 1], 290.43, strip_head[c], H_LABEL)
            tcell(STRIP_COLS[c], STRIP_COLS[c + 1], 294.73, strip_vals[c], strip_val_h[c])

        return fy, line, text, center

    def _paper_sheet(self, paper_w: float = 420.0, paper_h: float = 297.0) -> dict[str, float]:
        """An A3-landscape layout tab: the AMR sheet template with a viewport onto
        the plate at the nearest standard scale. Model space is untouched. Gives back the area
        that it shows: the plate with the sizes beside it."""
        layout = self._tab("A3 SHEET", paper_w, paper_h)
        draw_x, draw_y, draw_w, draw_h = self._draw_area(paper_w, paper_h)

        # viewport scale: smallest standard 1:N that fits the draw area (real mm)
        plate_w = float(self.model["plate"]["width_mm"])
        n_horiz = sum(1 for d in self.model.get("ducts", []) if float(d.get("rot_deg", 0)) % 180 == 0)
        plate_only_w = plate_w + (90.0 if n_horiz >= 2 else 0.0)  # rows.ts ROW_DIM_MARGIN_MM
        plate_only_h = self.plate_h + (NOTE_MARGIN_MM if self.has_unconfirmed else 0.0)  # the line under it
        content_w = max(1.0, PLATE_DIMS_LEFT_MM + plate_only_w)  # a plate of 0 mm still opens
        content_h = max(1.0, PLATE_DIMS_BELOW_MM + plate_only_h)
        need = max(plate_only_w / draw_w, plate_only_h / draw_h,
                   content_w / (draw_w + 2 * PLATE_DIMS_PAD_MM), content_h / (draw_h + 2 * PLATE_DIMS_PAD_MM))
        n_std = next((n for n in STD_SCALES if n >= need), STD_SCALES[-1])

        fy, _line, _text, _center = self._sheet_chrome(layout, paper_w, paper_h, f"1:{n_std:g}")

        # the viewport: paper size = real/N, showing the plate with the sizes beside it, centred
        vp_w, vp_h = content_w / n_std, content_h / n_std
        vp_cx = draw_x + draw_w / 2
        vp_cy_top = draw_y + draw_h / 2
        # model-space coords (already flipped/scaled by _to_dxf conventions)
        view_cx = (content_w / 2 - PLATE_DIMS_LEFT_MM) * self.scale
        view_cy = (self.plate_h - content_h / 2) * self.scale
        layout.add_viewport(
            center=(vp_cx, fy(vp_cy_top)),
            size=(vp_w, vp_h),
            view_center_point=(view_cx, view_cy),
            view_height=content_h * self.scale,
        )
        return {"x": -PLATE_DIMS_LEFT_MM, "y": 0.0, "w": content_w, "h": content_h}

    def _bom_sheets(self, paper_w: float = 420.0, paper_h: float = 297.0) -> None:
        """One or more BOM layout tabs ("BOM", or "BOM 1".."BOM N" when paginated):
        the AMR sheet template with the Bill-of-Materials table laid out in the draw
        area. Mirrors web/src/model/bomsheet.ts. No BOM rows → no tab."""
        rows_in = self.bom
        if not rows_in:
            return
        draw_x, draw_y, draw_w, draw_h = self._draw_area(paper_w, paper_h)
        table_w = BOM_TABLE_W_FRAC * draw_w
        table_x = draw_x + (draw_w - table_w) / 2
        col_w = [f * table_w for f in BOM_COL_F]
        col_x = [table_x]
        for w in col_w:
            col_x.append(col_x[-1] + w)
        table_top = draw_y + 10          # heading sits above the table
        bottom = draw_y + draw_h

        # wrap every row up front so pagination sees real heights
        wrapped: list[tuple[list[list[str]], float]] = []
        for r in rows_in:
            cells_raw = [
                _bom_dash(r.get("item_no")),
                _bom_dash(r.get("description")) + (" *" if r.get("confirm") else ""),
                _bom_dash(r.get("manufacturer")),
                _bom_dash(r.get("model")),
                str(r.get("qty", 0)),
            ]
            cells = [_wrap_cell(s, col_w[c]) for c, s in enumerate(cells_raw)]
            n = max(len(c) for c in cells)
            wrapped.append((cells, n * BOM_LINE_H + 2.4))

        # paginate: header repeats per page (no Total-parts row — matches bomsheet.ts)
        pages: list[list[tuple[list[list[str]], float]]] = [[]]
        y = table_top + BOM_HEAD_H
        for cells, h in wrapped:
            if y + h > bottom and pages[-1]:
                pages.append([])
                y = table_top + BOM_HEAD_H
            pages[-1].append((cells, h))
            y += h
        n_pages = len(pages)

        for pi, page_rows in enumerate(pages):
            name = "BOM" if n_pages == 1 else f"BOM {pi + 1}"
            layout = self._tab(name, paper_w, paper_h)
            _fy, line, text, center = self._sheet_chrome(layout, paper_w, paper_h, "-")

            # heading — just the title (no page counter, even across "BOM 1".."BOM N")
            text(BOM_HEADING, draw_x + draw_w / 2, draw_y + 6, 4.5 * ARIAL_CAP_PER_EM, "middle")  # em-spec -> cap

            # header row
            ry = table_top
            for c, head in enumerate(BOM_COL_HEAD):
                center(col_x[c], ry, col_w[c], BOM_HEAD_H, head, BOM_HEAD_FONT * ARIAL_CAP_PER_EM)
            ry += BOM_HEAD_H
            line(col_x[0], table_top + BOM_HEAD_H, col_x[5], table_top + BOM_HEAD_H)

            # data rows
            for cells, h in page_rows:
                for c in range(5):
                    lines_c = cells[c]
                    block_h = (len(lines_c) - 1) * BOM_LINE_H
                    base = ry + h / 2 - block_h / 2 + BOM_FONT * 0.35
                    for s in lines_c:
                        if s:
                            if BOM_COL_CENTER[c]:
                                text(s, col_x[c] + col_w[c] / 2, base, BOM_FONT * ARIAL_CAP_PER_EM, "middle")
                            else:
                                text(s, col_x[c] + 1.5, base, BOM_FONT * ARIAL_CAP_PER_EM, "start")
                        base += BOM_LINE_H
                ry += h
                line(col_x[0], ry, col_x[5], ry)

            # table outline + column separators (span header → last row on this page)
            line(col_x[0], table_top, col_x[5], table_top)
            for c in range(6):
                line(col_x[c], table_top, col_x[c], ry)

    def _panel(self) -> None:
        """The plate with everything on it."""
        p = self.model["plate"]
        self._rect(0, 0, float(p["width_mm"]), float(p["height_mm"]), "PLATE")
        for d in self.model.get("ducts", []):
            self._place_duct(d)
        if self.rails:
            self._lines(self.rails, RAIL)
        for g in self.model.get("groups", []):
            self._place_group(g)
        for e in self.model.get("elements", []):
            self._place_element(e)
        for l in self.model.get("labels", []):
            self._place_label(l)

    def _mistakes(self) -> None:
        if self.marks and MISTAKE_LAYER not in self.doc.layers:
            self.doc.layers.add(MISTAKE_LAYER, color=RED)
        for m in self.marks:
            self._place_mark(m)

    def _around(self) -> None:
        """What stands beside and under the plate, and the mistakes on it."""
        self._row_dims()
        self._plate_dims()
        self._mistakes()
        if self.note:
            self._text(self.note, 0, self.plate_h + (PLATE_DIMS_BELOW_MM + NOTE_MARGIN_MM / 2) * self.size,
                       min(16.0 * self.size, _width_fit(self.note, float(self.model["plate"]["width_mm"]), 0.95)),
                       align=ezdxf.enums.TextEntityAlignment.MIDDLE_LEFT)

    def build(self) -> ezdxf.document.Drawing:
        self._panel()
        self._around()
        self._show_all([self._paper_sheet()])  # A3 layout tab: frame + title block + viewport
        self._bom_sheets()                     # BOM layout tab(s): frame + title block + BOM table
        return self.doc


# A set is one line in a layout, however many parts it has: 80,000 parts took 11 seconds. A full cabinet has 500.
MAX_PARTS = 10_000
# A rail of 1 m has 40 lines at most.
MAX_RAIL_LINES = 20_000


def how_many_parts(model: dict[str, Any]) -> float:
    def count(group: Any) -> float:
        try:
            return max(0.0, float(group["count"]))
        except (KeyError, TypeError, ValueError):
            return 0.0  # shown as a mistake, not drawn
    return len(model.get("elements") or []) + sum(map(count, model.get("groups") or []))


def assemble(model: dict[str, Any], library: dict[str, Any], scale: float = 1.0,
             bom: list[dict[str, Any]] | None = None, marks: list[dict[str, Any]] | None = None,
             rails: str | None = None, beside: list[str] | None = None):
    return DxfAssembler(model, library, scale, bom, marks, rails, beside).build()
