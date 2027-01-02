"""Verification harness for the assembler (runs locally AND in CI).

Self-contained: it builds a synthetic equipment DXF in memory (no external file),
uploads it, and exercises the real assembler paths — rect/symbol geometry, an
UPLOADED DXF re-embedded as a block INSERT placed at rot 0 and rot 90 (the
rotated-anchor fix), which way turned parts and vertical text FACE (must match the
screen), a labelled stopper WIPEOUT, in-place set auto-numbering, and a set with
rail-aligned start/end caps. Writes out_service.dxf (+ .svg), audits it, and
asserts placement.
"""
from __future__ import annotations

import copy
import io
import json
import math
from collections import Counter
from pathlib import Path

import ezdxf
from ezdxf import bbox
from ezdxf.addons.drawing import RenderContext, Frontend, layout as dlayout
from ezdxf.addons.drawing import svg as ezsvg

import dxf_build
import dxf_upload


def _sample_dxf(w: float = 70.0, h: float = 100.0) -> bytes:
    """A synthetic equipment DXF (mm) — a body rectangle with a little internal
    detail, so the re-embedded block carries several entities. Extents = w × h."""
    doc = ezdxf.new("R2018", setup=True)
    doc.units = ezdxf.units.MM
    doc.header["$INSUNITS"] = 4
    msp = doc.modelspace()
    msp.add_lwpolyline([(0, 0), (w, 0), (w, h), (0, h), (0, 0)])
    msp.add_circle((w * 0.3, h * 0.7), 6)
    msp.add_circle((w * 0.7, h * 0.7), 6)
    msp.add_line((5, h * 0.3), (w - 5, h * 0.3))
    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")


# 1) upload the synthetic part -> measured size + a retained block_ref
up = dxf_upload.process_upload(_sample_dxf())
print("UPLOAD:", up["confirm_message"], "units:", up["units"])
assert up["ok"] and up["units_confirmed"], "sample should be mm and parse cleanly"
part_w, part_h, block_ref = up["width_mm"], up["height_mm"], up["block_ref"]
assert abs(part_w - 70) < 0.1 and abs(part_h - 100) < 0.1, f"measured {part_w}x{part_h}"

# 2) a library: the uploaded part as a dxf block; the rest as rects
library = {
    "plc_sample": {"source": "dxf", "name": "PLC (sample)",
                   "width_mm": part_w, "height_mm": part_h, "block_ref": block_ref},
    "psu_switching_24vdc": {"source": "rect", "name": "PSU 24VDC", "width_mm": 40, "height_mm": 110},
    "term_degson_2c_2_5": {"source": "rect", "name": "Degson 2C", "width_mm": 5.2, "height_mm": 50},
    "cust1": {"source": "rect", "name": "ACME-9", "width_mm": 60, "height_mm": 40, "custom": True},
    "stop_blue": {"source": "rect", "name": "Stopper", "width_mm": 8, "height_mm": 35},
    "lbl_x": {"source": "rect", "name": "", "width_mm": 8, "height_mm": 35, "label_plate": True},
    # end cover for the capped-set case (shorter than the terminal, own rail line)
    "cover": {"source": "rect", "name": "D-DS2.5", "width_mm": 2.2, "height_mm": 43.2, "rail_offset_mm": 21.6},
}

# 3) a tall-enclosure demo model (mirrors the web demo)
SD = 60.0
PLATE_W, PLATE_H = 800.0, 1500.0
model = {
    # Thai in the title on purpose: the engineer's real titles are Thai — it must
    # survive the DXF write/read round-trip intact (rendering is CAD's job)
    "project": {"name": "ตู้ RTU Service Test", "title2": "CABINET LAYOUT", "rev": "A",
                "project_no": "EE-NEX2025010", "drawing_no": "EE-NEX2025010-01",
                "sheet_no": "1 OF 1", "date": "19-AUG-2025", "rev_desc": "ISSUED FOR APPROVAL",
                "by": "PS", "chk": "SI"},
    "plate": {"width_mm": PLATE_W, "height_mm": PLATE_H, "origin": "top_left"},
    "ducts": [
        {"id": "WW_L", "x_mm": 0, "y_mm": 0, "length_mm": PLATE_H, "width_mm": SD, "label_h_mm": 60, "rot_deg": 90},
        {"id": "WW_R", "x_mm": PLATE_W - SD, "y_mm": 0, "length_mm": PLATE_H, "width_mm": SD, "label_h_mm": 60, "rot_deg": 90},
        {"id": "WW_top", "x_mm": SD, "y_mm": 110, "length_mm": PLATE_W - 2 * SD, "width_mm": 40, "label_h_mm": 60, "rot_deg": 0},
    ],
    "elements": [
        {"id": "e_plc0", "lib_key": "plc_sample", "tag": "PLC01", "x_mm": SD + 10, "y_mm": 170, "rot_deg": 0,
         "gap_before_mm": 0.1, "clearance_to_duct_mm": 3, "group_id": None, "locked": False},
        {"id": "e_plc90", "lib_key": "plc_sample", "tag": "PLC02", "x_mm": SD + 200, "y_mm": 170, "rot_deg": 90,
         "gap_before_mm": 0.1, "clearance_to_duct_mm": 3, "group_id": None, "locked": False},
        {"id": "e_psu", "lib_key": "psu_switching_24vdc", "tag": "PS01", "x_mm": SD + 400, "y_mm": 170, "rot_deg": 0,
         "gap_before_mm": 0.1, "clearance_to_duct_mm": 3, "group_id": None, "locked": False},
        {"id": "e_cust", "lib_key": "cust1", "tag": "U1", "x_mm": SD + 500, "y_mm": 320, "rot_deg": 0,
         "gap_before_mm": 0.1, "clearance_to_duct_mm": 3, "group_id": None, "locked": False},
        # a stopper + coincident label plate (locked pair): geometry should be masked
        {"id": "e_stop", "lib_key": "stop_blue", "tag": None, "x_mm": SD + 600, "y_mm": 170, "rot_deg": 0,
         "gap_before_mm": 0.1, "clearance_to_duct_mm": 3, "group_id": None, "locked": False, "pair_id": "ps1"},
        {"id": "e_lbl", "lib_key": "lbl_x", "tag": "X1", "x_mm": SD + 600, "y_mm": 170, "rot_deg": 0,
         "gap_before_mm": 0.1, "clearance_to_duct_mm": 3, "group_id": None, "locked": False, "pair_id": "ps1"},
    ],
    "groups": [
        {"id": "g_term", "kind": "set", "lib_key": "term_degson_2c_2_5", "count": 12,
         "internal_gap_mm": 0.1, "x_mm": SD + 10, "y_mm": 320, "rot_deg": 0,
         "tag_start": "B101", "tag_step": 1,
         "cap_start_key": "cover", "cap_end_key": "cover"},
    ],
    "labels": [
        {"id": "L1", "text": "24VDC", "anchor": "group:g_term", "dx_mm": 0, "dy_mm": -6, "rot_deg": 0},
    ],
}

# a BOM (as the TS core would send it: already aggregated + ITEM NO. collapsed) so
# the DXF gets its BOM layout tab; one row wraps long to exercise the row-growth path
bom_rows = [
    {"item_no": "PLC01, PLC02", "description": "IDEC FC6A CPU MODULE 24VDC",
     "manufacturer": "IDEC", "model": "FC6A-D16R1CEE", "qty": 2, "confirm": False},
    {"item_no": "B101-B112", "description": "DIN RAIL TERMINAL BLOCK 1 POLE, SPRING PUSH-IN TYPE, "
     "PITCH 5.2 MM, 600V/20A, WIRE RANGE 26-12 AWG", "manufacturer": "DEGSON",
     "model": "DS2.5-01P-11-00Z(H)", "qty": 12, "confirm": True},
    {"item_no": "-", "description": "Label for stopper", "manufacturer": "", "model": "", "qty": 1,
     "confirm": False},
]

# 4) assemble at 1:1, save, audit
doc = dxf_build.assemble(model, library, scale=1.0, bom=bom_rows)
doc.saveas("out_service.dxf")
auditor = doc.audit()
print("AUDIT errors:", len(auditor.errors))
assert not auditor.errors, "assembled DXF must audit clean"

# a layout with a cabinet around the panel (the browser sends the whole layout): the panel only, exactly as without
def _drawn(d) -> list:
    return [(tab, e.dxftype(), sorted((k, str(v)) for k, v in e.dxfattribs().items() if k not in ("handle", "owner")))
            for tab in d.layout_names() for e in d.layout(tab)]
_cabinet = {"drawing": {"model": "EX-06", "width_mm": 600, "geometry": {"views": {"front": {"x_mm": -10, "width_mm": 620}}}}}
assert _drawn(dxf_build.assemble({**model, "cabinet": _cabinet}, library, scale=1.0, bom=bom_rows)) == _drawn(doc), "the cabinet changed the DXF"

# 5) every part is now a named block (EQ_<lib_key>) so CAD can Count Block
msp = doc.modelspace()
all_inserts = [e for e in msp if e.dxftype() == "INSERT"]
by_block = Counter(e.dxf.name for e in all_inserts)
print("BLOCK INSERTS:", dict(by_block))
assert by_block["EQ_plc_sample"] == 2, "two uploaded-part placements"
assert by_block["EQ_psu_switching_24vdc"] == 1, "a rect part is a countable block"
assert by_block["EQ_term_degson_2c_2_5"] == 12, "each set member is a countable block"
assert by_block["EQ_cust1"] == 1, "a custom placeholder is its own countable block"
texts = [e.dxf.text for e in msp if e.dxftype() == "TEXT"]
assert "ACME-9" in texts, "custom part-no drawn centered inside the box"

# a labelled stopper masks its own geometry with exactly one WIPEOUT, and the
# marker text is still drawn (on top of the mask)
wipeouts = [e for e in msp if e.dxftype() == "WIPEOUT"]
assert len(wipeouts) == 1, f"one wipeout for the labelled stopper, got {len(wipeouts)}"
assert "X1" in texts, "the label marker reads over the masked stopper"
print("OK: labelled stopper masked by 1 wipeout, marker 'X1' on top")

# a SET auto-numbers its members in place (no explode needed): B101..B112
assert "B101" in texts and "B112" in texts, "set members are auto-tagged B101..B112"
print("OK: un-exploded set is auto-numbered B101..B112")

# the set's start/end caps are placed as their own countable blocks, rail-aligned
assert by_block["EQ_cover"] == 2, "one end cover per side of the capped set"
covers = [e for e in all_inserts if e.dxf.name == "EQ_cover"]
terms = [e for e in all_inserts if e.dxf.name == "EQ_term_degson_2c_2_5"]
# rail line (editor coords): members y=320 h=50 rail=345; cover rail_offset 21.6 →
# cover top = 345-21.6 = 323.4 → DXF lower-left y = plate_h - (323.4 + 43.2)
cover_ll_y = PLATE_H - (320 + 25 + 21.6)  # = plate_h - top - height, expanded
for c in covers:
    ext = bbox.extents([c], fast=False)
    assert abs(ext.extmin.y - cover_ll_y) < 0.1, f"cover not rail-aligned: {ext.extmin.y} vs {cover_ll_y}"
# start cap sits left of the first member
first_term_x = min(bbox.extents([t], fast=False).extmin.x for t in terms)
start_cap_x = min(bbox.extents([c], fast=False).extmin.x for c in covers)
assert start_cap_x < first_term_x, "start cap left of the members"
print("OK: capped set — 2 cover blocks, rail-aligned, flanking the members")

# what people see of a DIN rail comes from the web as lines; y is turned over like everything else
_rail = "M63 122.5 L537 122.5 M112.5 137.5 L117.5 137.5 A2.5 2.5 0 0 1 117.5 142.5 L112.5 142.5 A2.5 2.5 0 0 1 112.5 137.5 Z"
rdoc = dxf_build.assemble({**model, "rails": [{}]}, library, 1.0, rails=_rail)
_line, = rdoc.modelspace().query('LINE[layer=="DIN_RAIL"]')
assert abs(_line.dxf.start.y - (PLATE_H - 122.5)) < 1e-6 and (_line.dxf.start.x, _line.dxf.end.x) == (63, 537)
_slot, = rdoc.modelspace().query('LWPOLYLINE[layer=="DIN_RAIL"]')
_ext = bbox.extents([_slot], fast=False)
assert _slot.closed and abs(_ext.size.x - 10) < 0.01 and abs(_ext.size.y - 5) < 0.01, f"a slot of 10 x 5 mm, not {_ext.size}"
assert not rdoc.audit().errors and "DIN_RAIL" not in doc.layers, "and no layer without a rail"
_small = dxf_build.assemble(model, library, 0.01, rails=_rail).modelspace()
assert abs(_small.query('LINE[layer=="DIN_RAIL"]')[0].dxf.end.x - 5.37) < 1e-6, "1:100 too"
_ext = bbox.extents(_small.query('LWPOLYLINE[layer=="DIN_RAIL"]'), fast=False)
assert abs(_ext.size.x - 0.1) < 1e-4 and abs(_ext.size.y - 0.05) < 1e-4, f"its slots are round there, too: {_ext.size}"
print("OK: DIN rails on a layer of their own, with slots")

# a set that is turned by 90 or 270 stands upright: one piece below the other on one line, as in sets.test.ts, and its tags at the left
_up_lib = {"term": {"source": "rect", "name": "T", "band": 4, "width_mm": 5, "height_mm": 50}, "cover": {"source": "rect", "name": "C", "width_mm": 2, "height_mm": 44, "rail_offset_mm": 20}}
for _rot, _cap_x in ((90, 101), (270, 105)):
    _set = {"id": "g", "lib_key": "term", "count": 3, "internal_gap_mm": 0.1, "x_mm": 100, "y_mm": 400, "rot_deg": _rot, "cap_start_key": "cover", "cap_end_key": "cover", "tag_start": "1"}
    udoc = dxf_build.assemble({**model, "ducts": [], "elements": [], "labels": [], "groups": [_set]}, _up_lib, 1.0, beside=["g"])
    _boxes = [bbox.extents([i], fast=False) for i in udoc.modelspace().query("INSERT")]
    _got = [tuple(round(v, 2) for v in (b.extmin.x, PLATE_H - b.extmax.y, b.size.x, b.size.y)) for b in _boxes]
    assert _got == [(_cap_x, 400, 44, 2), (100, 402.1, 50, 5), (100, 407.2, 50, 5), (100, 412.3, 50, 5), (_cap_x, 417.4, 44, 2)], _got
    _tags = [(t.dxf.text, round(t.get_placement()[1].x, 2), round(PLATE_H - t.get_placement()[1].y, 2)) for t in udoc.modelspace().query("TEXT") if t.dxf.text in "123"]
    assert _tags == [("1", 97.5, 404.6), ("2", 97.5, 409.7), ("3", 97.5, 414.8)], _tags
print("OK: an upright set runs from top to bottom")

# the two uploaded-part INSERTs must NOT overlap (rotated-anchor fix)
plc = [e for e in all_inserts if e.dxf.name == "EQ_plc_sample"]
boxes = []
for ins in plc:
    ext = bbox.extents([ins], fast=False)
    boxes.append((round(ins.dxf.rotation), ext.extmin, ext.extmax))
    print(f"  PLC rot={ins.dxf.rotation:>3.0f} ll=({ext.extmin.x:.1f},{ext.extmin.y:.1f}) "
          f"size={ext.size.x:.1f}x{ext.size.y:.1f}")
assert len(plc) == 2
(_, amin, amax), (_, bmin, bmax) = boxes[0], boxes[1]
overlap = amin.x < bmax.x and amax.x > bmin.x and amin.y < bmax.y and amax.y > bmin.y
assert not overlap, "the two placements must NOT overlap (rotated-anchor fix)"
print("OK: no overlap between rot0 and rot90 placements")

# 6) verify rot=90 footprint swapped W x H (the editor turns clockwise, so the DXF
# angle of a part turned 90° is 270°)
rot90 = next(b for b in boxes if b[0] == 270)
sw, sh = rot90[2].x - rot90[1].x, rot90[2].y - rot90[1].y
assert abs(sw - part_h) < 0.5 and abs(sh - part_w) < 0.5, "rot90 must swap W x H"
print(f"OK: rot90 footprint {sw:.1f}x{sh:.1f} == swapped {part_h:.1f}x{part_w:.1f}")

# 6b) which way things FACE. Size and position can be right with a part upside down
# (it was, for 90°/270°, until 2026-12), so follow one mark, 5 mm in from the part's
# top-left corner. SAME table as web/src/render/toSvg.test.ts — change one, change both.
_marked = ezdxf.new("R2018", setup=True)
_marked.units = ezdxf.units.MM
_marked.modelspace().add_lwpolyline([(0, 0), (70, 0), (70, 100), (0, 100), (0, 0)])
_marked.modelspace().add_circle((5, 95), 2)  # DXF y is up: 95 = 5 mm below the top edge
_buf = io.StringIO()
_marked.write(_buf)
_up = dxf_upload.process_upload(_buf.getvalue().encode("utf-8"))
_lib = {"marked": {"source": "dxf", "name": "Marked", "width_mm": 70, "height_mm": 100, "block_ref": _up["block_ref"]},
        "lbl": {"source": "rect", "name": "", "width_mm": 8, "height_mm": 35, "label_plate": True}}
FX, FY, FPH = 200.0, 300.0, 1000.0
for face_scale in (1.0, 0.01):
    for rot, corner, dx, dy in ((0, "top-left", 5, 5), (90, "top-right", 95, 5),
                                (180, "bottom-right", 65, 95), (270, "bottom-left", 5, 65)):
        placed = {"lib_key": "marked", "tag": None, "x_mm": FX, "y_mm": FY, "rot_deg": rot}
        # a loose part and a set member take the same path — check both
        for kind, m in (("part", {"elements": [{"id": "e", **placed}]}),
                        ("set", {"elements": [], "groups": [{"id": "g", "count": 1, **placed}]})):
            fdoc = dxf_build.assemble({"plate": {"width_mm": 800, "height_mm": FPH}, **m}, _lib, scale=face_scale)
            ins = next(e for e in fdoc.modelspace() if e.dxftype() == "INSERT")
            c = next(e for e in ins.virtual_entities() if e.dxftype() == "CIRCLE").dxf.center
            got = (c.x / face_scale - FX, FPH - c.y / face_scale - FY)  # back to editor mm, from the part's corner
            assert abs(got[0] - dx) < 0.1 and abs(got[1] - dy) < 0.1, \
                f"{kind} turned {rot}: mark should be at the {corner} {(dx, dy)}, got {got}"
print("OK: turned parts and sets face the same way as on screen (0/90/180/270, 1:1 and 1:100)")

# vertical text reads bottom-to-top (DXF 90°), like the engineer's as-built sheets; a
# marker's text turns with its plate
tdoc = dxf_build.assemble({
    "plate": {"width_mm": 800, "height_mm": FPH},
    "ducts": [{"id": "d", "x_mm": 0, "y_mm": 0, "length_mm": FPH, "width_mm": 60, "label_h_mm": 60, "rot_deg": 90}],
    "elements": [{"id": f"l{r}", "lib_key": "lbl", "tag": f"M{r}", "x_mm": 100 + r, "y_mm": 100, "rot_deg": r}
                 for r in (0, 90, 180, 270)],
}, _lib)
facing = {e.dxf.text: round(e.dxf.rotation) % 360 for e in tdoc.modelspace() if e.dxftype() == "TEXT"}
assert facing == {"WIRE DUCT 60X60 MM": 90, "M0": 90, "M90": 0, "M180": 270, "M270": 180,
                  "1000": 90, "800": 0}, f"text facing: {facing}"  # the last two: the size of the plate
print("OK: vertical text reads bottom-to-top; a marker's text turns with its plate")
high = {}
for long in (1500, 600, 200):
    d = dxf_build.assemble({"plate": {"width_mm": 800, "height_mm": 1500}, "elements": [], "ducts": [{"id": "d", "x_mm": 0, "y_mm": 0, "length_mm": long, "width_mm": 60, "label_h_mm": 60, "rot_deg": 90}]}, _lib)
    high[long] = next(e.dxf.height for e in d.modelspace() if e.dxftype() == "TEXT" and e.dxf.text.startswith("WIRE"))
assert high[1500] == high[600] == 36 and abs(high[200] / dxf_build.ARIAL_CAP_PER_EM * 0.62 * 18 - 192) < 0.01, high
print("OK: the text of a short duct stays on it")

# 6c) a free label prints where it was dropped: dx/dy is its top-left corner, the text
# starts at the baseline 8.79 mm below it. SAME numbers as web/src/render/toSvg.test.ts.
for rot, bx, by in ((0, 0.0, 8.79), (90, -8.79, 0.0)):
    ldoc = dxf_build.assemble({
        "plate": {"width_mm": 800, "height_mm": FPH},
        "elements": [{"id": "e", "lib_key": "marked", "tag": None, "x_mm": 200, "y_mm": 200, "rot_deg": 0}],
        "labels": [{"id": "l", "text": "24VDC", "anchor": "element:e", "dx_mm": 5, "dy_mm": 46, "rot_deg": rot}],
    }, _lib)
    t = next(e for e in ldoc.modelspace() if e.dxftype() == "TEXT")
    align, start, _ = t.get_placement()
    assert align == ezdxf.enums.TextEntityAlignment.LEFT, f"label must start at its corner, not {align}"
    assert abs(start.x - (205 + bx)) < 0.01 and abs(FPH - start.y - (246 + by)) < 0.01, \
        f"label turned {rot}: baseline starts at {(start.x, FPH - start.y)}"
    assert round(t.dxf.rotation) % 360 == -rot % 360
print("OK: a free label starts where it was put on the canvas")

# 6d) fitted text stays inside its part. DXF height is the CAP height, so measure with
# Arial's real letter widths (em) over 0.716 — an average-width guess can't check itself.
_EM = {**{c: 0.556 for c in "0123456789"}, "B": 0.667, "X": 0.667, "A": 0.667, "C": 0.722, "D": 0.722,
       "F": 0.611, "R": 0.722, "E": 0.667, "W": 0.944, "N": 0.722, "I": 0.278, "G": 0.778, "L": 0.556,
       "M": 0.833, "P": 0.667, "-": 0.333}
def _arial_width(s: str, cap_h: float) -> float:
    return sum(_EM[c] for c in s) * cap_h / 0.716
for tag in ("X1", "X12", "B101", "B1012"):
    tag_w = _arial_width(tag, dxf_build._tag_font(tag, 5.2, 4))
    assert tag_w <= 5.2, f"terminal number {tag} is {tag_w:.1f} mm wide on a 5.2 mm terminal"
for text, bw, bh in (("FC6A-D16R1CEE", 60, 60), ("WARNING-LAMP", 35, 8), ("ACME-9", 60, 40)):
    name_w = _arial_width(text, dxf_build._fit_font(text, bw, bh))
    assert name_w <= bw, f"{text} is {name_w:.1f} mm wide in a {bw} mm box"
assert dxf_build._tag_font("X1", 5.2, 4) == 2.5 and dxf_build._tag_font("PLC01", 70, 2) == 3.5, \
    "short tags keep their shop-drawing height"
print("OK: terminal numbers and part names stay inside their part")

# 6e) a size nobody confirmed is dashed, with a line under the plate saying what that means
# — and a drawing without one gets neither. SAME text as web/src/render/toSvg.ts.
_est = {"est": {"source": "rect", "name": "", "width_mm": 60, "height_mm": 60, "custom": True, "confirm": True},
        "ok": {"source": "rect", "name": "", "width_mm": 60, "height_mm": 60, "custom": True, "confirm": False}}
def _est_doc(key: str, scale: float = 1.0, in_set: bool = False):
    part = {"id": "e", "lib_key": key, "tag": None, "x_mm": 100, "y_mm": 100, "rot_deg": 0}
    grp = {"id": "g", "lib_key": "ok", "cap_end_key": key, "count": 2, "x_mm": 100, "y_mm": 100, "rot_deg": 0}
    return dxf_build.assemble({"plate": {"width_mm": 800, "height_mm": FPH}, "elements": [] if in_set else [part],
                               "groups": [grp] if in_set else []}, _est, scale)
for scale in (1.0, 0.01):
    for in_set in (False, True):
        edoc = _est_doc("est", scale, in_set)
        lines = list(edoc.blocks.get("EQ_est").query("LINE"))
        assert not edoc.blocks.get("EQ_est").query("LWPOLYLINE") and len(lines) == 20, "60x60 → 5 dashes a side"
        for l in lines:
            assert abs(math.dist(l.dxf.start, l.dxf.end) - 8) < 0.01, "8 mm dashes, 5 mm gaps"
        ends = {(round(p.x, 2), round(p.y, 2)) for l in lines for p in (l.dxf.start, l.dxf.end)}
        assert {(0, 0), (60, 0), (60, 60), (0, 60)} <= ends, "corners stay closed (and snap-able)"
        note = [t for t in edoc.modelspace().query("TEXT") if t.dxf.text == dxf_build.UNCONFIRMED_NOTE]
        assert len(note) == 1 and abs(note[0].get_placement()[1].y - -45 * scale) < 1e-6, "one line, under the width of the plate"
        vp = [v for v in edoc.layouts.get("A3 SHEET").query("VIEWPORT") if v.dxf.id != 1][-1]
        bottom = vp.dxf.view_center_point.y - vp.dxf.view_height / 2
        assert abs(bottom - -60 * scale) < 1e-6, "the A3 sheet must show that line too"
    plain = _est_doc("ok", scale)
    assert plain.blocks.get("EQ_ok").query("LWPOLYLINE") and not plain.blocks.get("EQ_ok").query("LINE")
    assert not [t for t in plain.modelspace().query("TEXT") if "DASHED" in t.dxf.text]
assert len(edoc.audit().errors) == 0
print("OK: an unconfirmed size is dashed and explained; a confirmed one is not")

# 6f) what can't be drawn is a red box on a layer of its own, and nothing else is drawn for it.
# The web lays the boxes out (web/src/model/marks.ts); a drawing without mistakes has no such layer.
_bad_lib = {"ok": {"source": "rect", "name": "OK", "width_mm": 10, "height_mm": 50},
            "flat": {"source": "rect", "name": "FLAT", "width_mm": 0, "height_mm": 50}}
_at = {"x_mm": 100, "y_mm": 200, "rot_deg": 0}
_mark = {"kind": "element", "id": "x", "whole": True, "box": {"x": 100, "y": 200, "w": 40, "h": 40},
         "texts": [{"text": "PART", "cx": 120, "cy": 215.5, "em": 6}, {"text": "MISSING", "cx": 120, "cy": 224.5, "em": 6}]}
_bad = {
    "part missing": {"elements": [{"id": "x", "lib_key": "gone", "tag": "RL1", **_at}]},
    "part without a size": {"elements": [{"id": "x", "lib_key": "flat", "tag": "RL1", **_at}]},
    "set: part missing": {"groups": [{"id": "x", "lib_key": "gone", "count": 3, "tag_start": "B1", **_at}]},
    "set: part without a size": {"groups": [{"id": "x", "lib_key": "flat", "count": 3, **_at}]},
    "set of 0": {"groups": [{"id": "x", "lib_key": "ok", "count": 0, "cap_start_key": "ok", **_at}]},
    "set of 2.5": {"groups": [{"id": "x", "lib_key": "ok", "count": 2.5, **_at}]},
    "duct of 0": {"ducts": [{"id": "x", "length_mm": 0, "width_mm": 40, "label_h_mm": 60, **_at}]},
    "duct below 0": {"ducts": [{"id": "x", "length_mm": 300, "width_mm": -40, "label_h_mm": 60, **_at}]},
}
for scale in (1.0, 0.01):
    for what, m in _bad.items():
        bdoc = dxf_build.assemble({"plate": {"width_mm": 800, "height_mm": FPH}, "elements": [], **m}, _bad_lib, scale, marks=[_mark])
        drawn = [e for e in bdoc.modelspace() if e.dxf.layer == "MISTAKE"]
        assert not [e for e in bdoc.modelspace() if e.dxf.layer not in ("MISTAKE", "PLATE", "TEXT")], what
        kinds = Counter((e.dxftype(), e.dxf.layer) for e in drawn)
        assert kinds == {("WIPEOUT", "MISTAKE"): 1, ("LWPOLYLINE", "MISTAKE"): 1, ("TEXT", "MISTAKE"): 2}, f"{what}: {kinds}"
        assert bdoc.layers.get("MISTAKE").dxf.color == 1, "red"
        box = bbox.extents([e for e in drawn if e.dxftype() == "LWPOLYLINE"], fast=True)
        assert math.dist((box.extmin.x, box.extmin.y), (100 * scale, (FPH - 240) * scale)) < 1e-6 and abs(box.size.x - 40 * scale) < 1e-6
        t = next(e for e in drawn if e.dxftype() == "TEXT" and e.dxf.text == "PART")
        _, p, _ = t.get_placement()
        assert math.dist((p.x, p.y), (120 * scale, (FPH - 215.5) * scale)) < 1e-6 and abs(t.dxf.height - 6 * 0.716 * scale) < 1e-6
        assert not bdoc.audit().errors, what
# a set with a missing cap is drawn, without the cap
cdoc = dxf_build.assemble({"plate": {"width_mm": 800, "height_mm": FPH}, "elements": [],
                           "groups": [{"id": "x", "lib_key": "ok", "count": 3, "cap_end_key": "gone", **_at}]}, _bad_lib, marks=[_mark])
assert Counter(e.dxf.name for e in cdoc.modelspace().query("INSERT")) == {"EQ_ok": 3}
# a plate of 0 mm still gives a file; a drawing without mistakes doesn't have the layer
assert not dxf_build.assemble({"plate": {"width_mm": 0, "height_mm": 0}, "elements": []}, {}).audit().errors
assert "MISTAKE" not in doc.layers
print("OK: what can't be drawn is a red box that says why")

# 6g) the size of the plate: its height at the left, its width below. SAME places as web/src/model/plateDims.test.ts
def _plate_doc(w: float, h: float, scale: float = 1.0, **more):
    return dxf_build.assemble({"plate": {"width_mm": w, "height_mm": h}, "elements": [], **more}, _est, scale)
for scale in (1.0, 0.01):
    pdoc = _plate_doc(540, 1040.25, scale)
    lines = {tuple(round(v / scale, 3) + 0.0 for p in sorted([(l.dxf.start.x, l.dxf.start.y), (l.dxf.end.x, l.dxf.end.y)]) for v in p)
             for l in pdoc.modelspace().query("LINE") if l.dxf.layer == "TEXT"}
    assert {(-28, 1040.25, 0, 1040.25), (-28, 0, 0, 0), (-24, 0, -24, 1040.25)} <= lines, f"its height, at the left: {lines}"
    assert {(0, -28, 0, 0), (540, -28, 540, 0), (0, -24, 540, -24)} <= lines, f"its width, below: {lines}"
    assert len(lines) == 6 + 4, "and a tick at each of the four ends"
    placed = {t.dxf.text: (tuple(round(v / scale, 3) for v in t.get_placement()[1])[:2], round(t.dxf.rotation), round(t.dxf.height / scale, 6))
              for t in pdoc.modelspace().query("TEXT")}
    assert placed == {"1040.25": ((-28, 520.125), 90, 16), "540": ((270, -20), 0, 16)}, f"real mm at every scale: {placed}"
    assert not pdoc.audit().errors
for w, h in ((0, 1500), (700, 0), (-5, 1500)):
    assert not _plate_doc(w, h).modelspace().query("LINE TEXT"), "a plate with a wrong size has no sizes"
print("OK: the size of the plate stands beside it, at the left and below")

# 6h) and no plate gets a smaller scale on the A3 sheet because of it: the sizes may use a little of the empty pad
_rows = [{"id": f"r{y}", "x_mm": 0, "y_mm": y, "length_mm": 300, "width_mm": 40, "label_h_mm": 60, "rot_deg": 0} for y in (0, 240)]
_frame = (dxf_build.SHEET_MARGIN_X, dxf_build.SHEET_MARGIN_TOP, dxf_build.SHEET_BAND_MM)
for (w, h), want in {(400, 460): 2, (600, 600): 2.5, (690, 1218): 5, (1200, 1200): 5, (700, 1500): 10, (1600, 2400): 10, (2400, 2400): 10,
                       (700, 1219): 10, (690, 400): 2.5, (200, 229): 1, (200, 230): 2}.items():  # these just fit, or just don't
    pdoc = _plate_doc(w, h, ducts=_rows)
    sheet = pdoc.layouts.get("A3 SHEET")
    vp = [v for v in sheet.query("VIEWPORT") if v.dxf.id != 1][-1]
    n = vp.dxf.view_height / vp.dxf.height
    assert abs(n - want) < 1e-6 and f"1:{want:g}" in [t.dxf.text for t in sheet.query("TEXT")], f"{w}x{h}: 1:{n:g}, not 1:{want}"
    cx, cy, wide, high = vp.dxf.center.x, 297 - vp.dxf.center.y, vp.dxf.width, vp.dxf.height
    assert cx - wide / 2 > _frame[0] + 1 and cy - high / 2 > _frame[1] + 1 and cy + high / 2 < 297 - _frame[2] - 1, f"{w}x{h}: inside the frame"
    see = vp.dxf.view_center_point
    assert math.dist((see.x - n * wide / 2, see.y - n * high / 2), (-46, -30)) < 1e-6, "the sheet starts left of the height, and under the width"
    assert math.dist((see.x + n * wide / 2, see.y + n * high / 2), (w + 90, h)) < 1e-6
print("OK: the A3 sheet shows the size of the plate, at the scale it had without it")

# 7) the paper-space sheet: A3 layout tab with the AMR title band + a viewport
sheet = doc.layouts.get("A3 SHEET")
s_texts = [e.dxf.text for e in sheet if e.dxftype() == "TEXT"]
vports = [e for e in sheet if e.dxftype() == "VIEWPORT"]
for expected in ("DRAWING NO.", "EE-NEX2025010-01", "ตู้ RTU Service Test", "CABINET LAYOUT",
                 "ISSUED FOR APPROVAL", "REFERENCE DRAWING NO."):
    assert expected in s_texts, f"sheet text missing: {expected!r}"
# and the Thai title must survive the FILE round-trip (UTF-8 R2018 DXF), not just
# the in-memory doc — reload what we saved and find it again
_reloaded = ezdxf.readfile("out_service.dxf")
_r_texts = [e.dxf.text for e in _reloaded.layouts.get("A3 SHEET") if e.dxftype() == "TEXT"]
assert "ตู้ RTU Service Test" in _r_texts, "Thai title lost in DXF file round-trip"
print("OK: Thai title survives the DXF write/read round-trip")
# one horizontal duct -> no row-dim margin (mirrors web contentWidth): content is the
# 800x1500 plate with its size beside it; in the ~392x239 draw area that needs 1:6.28 -> std 1:10
assert "1:10" in s_texts, f"expected scale 1:10 in {[t for t in s_texts if t.startswith('1:')]}"
assert len(vports) >= 1, "sheet must carry a viewport onto the plate"
vp = vports[-1]
assert abs(vp.dxf.width - (46 + 800) / 10) < 0.1 and abs(vp.dxf.height - (1500 + 30) / 10) < 0.1, \
    f"viewport {vp.dxf.width}x{vp.dxf.height} should be content/10"
print("OK: A3 SHEET layout — title band populated, viewport at 1:10")

# 7a) long names stay inside their cell: the same lines and heights as on the PDF
_cases = Path(__file__).parent.parent / "web" / "src" / "model" / "fitCell.cases.json"
for _c in json.loads(_cases.read_text(encoding="utf-8")):
    _lines, _h = dxf_build._fit_cell(_c["text"], _c["width"], _c["h"], _c["two"])
    assert _lines == _c["lines"] and abs(_h - _c["fits"]) < 1e-4, f"differs from the web: {_c} -> {_lines} {_h}"
_long = "PROVINCIAL WATERWORKS AUTHORITY, REGION 10 (NAKHON SAWAN), PHASE 2"
_m = copy.deepcopy(model)
_m["project"].update(client=_long, designer=_long, name=_long, title2="", drawing_no=_long, rev_desc=_long, by=_long)
_sheet = dxf_build.assemble(_m, library, 1.0).layouts.get("A3 SHEET")
_edges = [(e.dxf.start.x, *sorted((e.dxf.start.y, e.dxf.end.y))) for e in _sheet.query("LINE") if e.dxf.start.x == e.dxf.end.x]
_parts = [e for e in _sheet.query("TEXT") if len(e.dxf.text) > 12 and e.dxf.text in _long]
assert len(_parts) == 3 * 2 + 3, f"client, designer, name on two lines, the others on one: {[e.dxf.text for e in _parts]}"
for _e in _parts:
    _w = dxf_build._width_em(_e.dxf.text) * _e.dxf.height / dxf_build.ARIAL_CAP_PER_EM
    _x = _e.dxf.insert.x if _e.dxf.halign == 0 else _e.dxf.align_point.x - _w / 2
    _y = (_e.dxf.insert if _e.dxf.halign == 0 else _e.dxf.align_point).y
    _next = min(x for x, low, high in _edges if x > _x and low < _y < high)
    assert _x + _w < _next, f"{_e.dxf.text!r} runs over the line at {_next}"
print("OK: long names stay inside the title block, as on the PDF")

# 7b) the BOM layout tab: same frame/title band + the BOM table (no viewport)
bom_sheet = doc.layouts.get("BOM")
b_texts = [e.dxf.text for e in bom_sheet if e.dxftype() == "TEXT"]
for expected in ("BILL OF MATERIALS", "ITEM NO.", "DESCRIPTION", "MANUFACTURER", "MODEL", "QTY",
                 "PLC01, PLC02", "FC6A-D16R1CEE", "B101-B112", "DRAWING NO."):
    assert expected in b_texts, f"BOM sheet text missing: {expected}"
# every paper layout has the default "main" viewport (id 1); the BOM tab must add no
# CONTENT viewport (id > 1) — unlike the layout sheet, which puts the plate in one
content_vps = [e for e in bom_sheet if e.dxftype() == "VIEWPORT" and e.dxf.id != 1]
assert not content_vps, "BOM sheet carries no content viewport"
assert "Total parts" not in b_texts, "no Total-parts row on the BOM drawing sheet"
# the estimate marker rides the wrapped description (confirm=True row)
assert any("*" in t for t in b_texts), "unconfirmed estimate keeps its * marker"
# paper-space heights are EM specs × cap factor (DXF height = CAP height in CAD),
# so the CAD sheet matches the PDF sheet and long lines stay inside their column:
# 2.0mm BOM rows must land as 2.0 × 0.716 TEXT height
b_heights = {round(e.dxf.height, 3) for e in bom_sheet if e.dxftype() == "TEXT"}
want = round(2.0 * dxf_build.ARIAL_CAP_PER_EM, 3)
assert want in b_heights, f"BOM row text height should be {want} (cap-converted), got {sorted(b_heights)}"
assert 2.0 not in b_heights, "raw EM height must not reach the DXF (cap conversion skipped?)"
print("OK: BOM layout tab — framed sheet, table populated, ITEM NO. ranges intact, cap-height converted")

# 7c) the tabs: none is empty, the frame of a window is never printed, and Thai letters are in a font that has them
assert doc.layouts.names_in_taborder() == ["Model", "A3 SHEET", "BOM"], doc.layouts.names_in_taborder()
_frames = doc.layers.get("VIEWPORTS")
assert _frames.dxf.plot == 0 and all(v.dxf.layer == "VIEWPORTS" for v in sheet.query("VIEWPORT")), "the frame of the window is printed"
_font = {e.dxf.text: doc.styles.get(e.dxf.style).dxf.font for e in [*sheet.query("TEXT"), *msp.query("TEXT")]}
assert _font["ตู้ RTU Service Test"] == "tahoma.ttf" and _font["CABINET LAYOUT"] == _font["24VDC"] == "arial.ttf", _font
assert "THAI" not in _plate_doc(400, 460).styles, "without a Thai letter there is no style for it"
print("OK: no empty tab, no printed window frame, Thai letters in Tahoma")

# 7d) when the file opens you see all of it, at both scales: the plate with its sizes, row heights and the line under it
for _scale in (1.0, 0.01):
    for _w, _h, _ducts in ((400, 460, _rows), (2400, 500, _rows), (300, 2000, [])):
        _doc = _plate_doc(_w, _h, _scale, ducts=_ducts)
        _view = _doc.viewports.get("*Active")[0].dxf
        _wide, _high, _c = _view.height * 1.6, _view.height, _view.center
        for _x, _y in ((-46, -30), (_w + (90 if _ducts else 0), _h)):  # left of and under the plate, right of it and its top
            assert abs(_x * _scale - _c.x) <= _wide / 2 + 1e-6 and abs(_y * _scale - _c.y) <= _high / 2 + 1e-6, f"{_w}x{_h} at {_scale}: ({_x}, {_y}) is out of sight"
        assert _high <= 1.001 * _scale * max(_h + 30, (_w + 46 + 90) / 1.6), "and not much more than that"
print("OK: the file opens with all of the drawing in sight")

# 8) also dump an SVG of the result for eyeballing
backend = ezsvg.SVGBackend()
Frontend(RenderContext(doc), backend).draw_layout(msp)
page = dlayout.Page(0, 0, dlayout.Units.mm, margins=dlayout.Margins.all(0))
open("out_service.svg", "w", encoding="utf-8").write(backend.get_string(page))
print("wrote out_service.dxf + out_service.svg")
print("ALL ASSERTIONS PASSED")
