"""Harness: the DXF of a panel in its cabinet (runs locally AND in CI, no files or network needed).

The web works out where everything is. This request is one of its own (web/src/render/cabinetDxf.example.json, its tests keep
it up to date): an invented cabinet with a second door, every option, parts on the doors, fans and filters on both sides, and a
small layout. The DXF is written, read again like a CAD program does it, and compared with the request.
"""
from __future__ import annotations

import copy
import io
import json
import logging
import math
from collections import Counter
from pathlib import Path

import ezdxf
from ezdxf import bbox
from fastapi.testclient import TestClient

import app
import dxf_in_cabinet
import dxf_upload

REQUEST = json.loads((Path(__file__).parent.parent / "web/src/render/cabinetDxf.example.json").read_text(encoding="utf-8"))
CABINET, PLATE_H, CAP = REQUEST["cabinet"], REQUEST["model"]["plate"]["height_mm"], 0.716
VIEWS = {v["view"]: v for v in CABINET["views"]}
BLOCKS = dxf_in_cabinet.BLOCKS | dxf_in_cabinet.BOTH_SIDES  # this one has two sides


def built(change=lambda r: None):
    r = copy.deepcopy(REQUEST)
    change(r)
    buf = io.StringIO()
    dxf_in_cabinet.assemble(r["model"], r["library"], r["cabinet"], r["bom"], r["marks"], r.get("rails"), r.get("beside")).write(buf)
    buf.seek(0)
    doc = ezdxf.read(buf)
    assert not doc.audit().errors, "the DXF must be without errors"
    return doc


def close(a, b, by: float = 0.011) -> bool:
    return len(a) == len(b) and all(abs(p - q) <= by for p, q in zip(a, b))


def no_parts(r):
    """As if nothing was on the doors and on the sides. Those parts have a check of their own (16)."""
    for view in r["cabinet"]["views"]:
        view.pop("door", None)


doc = built(no_parts)
msp = doc.modelspace()

# 1) one file, in real mm, with these tabs and no empty one
assert doc.layouts.names_in_taborder() == ["Model", "CABINET", "PANEL", "BOM"], doc.layouts.names_in_taborder()
assert doc.units == ezdxf.units.MM
print("OK: the tabs CABINET, PANEL and BOM, and nothing else")

# 2) each view is a block that stands where the web wants it, on the ground of the panel
inserts = {e.dxf.name: e for e in msp.query("INSERT") if not e.dxf.name.startswith("EQ_")}
assert set(inserts) == {"CABINET_FRONT", "CABINET_INNER", "CABINET_PLATE", "CABINET_LEFT", "CABINET_RIGHT", "NUTS"}
for view, v in VIEWS.items():
    e = inserts[BLOCKS[view]]
    assert close(e.dxf.insert.vec2, (v["x"], PLATE_H - v["y"] - v["height"])) and abs(e.dxf.insert.y) < 0.02, f"{view}: {e.dxf.insert}"
    assert e.dxf.layer == "CABINET" and e.dxf.get("rotation", 0) == 0 and e.dxf.xscale == e.dxf.yscale == 1
one_side = [e.dxf.name for e in built(lambda r: r["cabinet"]["views"].pop(3)).modelspace().query("INSERT") if "SIDE" in e.dxf.name or "RIGHT" in e.dxf.name]
assert one_side == ["CABINET_SIDE"], f"a cabinet with one side has the name that it always had: {one_side}"
print("OK: every view is a block, on the same ground as the panel")

# 3) its lines: how many, of which kind, and where. A circle is a circle, so CAD finds its middle.
front = doc.blocks.get("CABINET_FRONT")
kinds = Counter((e.dxftype(), e.dxf.layer) for e in front)
assert kinds == {("LWPOLYLINE", "CABINET"): 8, ("LINE", "CABINET"): 2, ("CIRCLE", "CABINET"): 4}, kinds
outline = next(e for e in front.query("LWPOLYLINE") if len(e) == 4 and e.closed and (0, 0) in [tuple(p) for p in e.get_points("xy")])
assert sorted(tuple(p) for p in outline.get_points("xy")) == [(0, 0), (0, 901), (600, 0), (600, 901)], "600 × 901, from its lower left corner"
roof = [[tuple(p) for p in e.get_points("xy")] for e in front.query("LWPOLYLINE") if len(e) == 3]
assert [(610, 921), (-10, 921), (-10, 901)] in roof, "y goes up in a DXF"  # as in a mirror: the lock is on the right side
for c in front.query("CIRCLE"):  # the handle and the master key lock on the right side of the door
    assert c.dxf.radius in (2.6, 6.5, 11) and 540 < c.dxf.center.x < 625, (c.dxf.center, c.dxf.radius)
# three quarters of a circle that a straight line closes; a bend with the radius 0, as real drawings have; a closed line back and forth
odd = "M114 100A14 14 0 0 1 100 114A14 14 0 0 1 86 100A14 14 0 0 1 100 86Z", "M0 0L50 0A0 0 0 0 0 50 0L50 50", "M0 0L5 0Z"
shapes = [e for e in built(lambda r: (no_parts(r), r["cabinet"]["views"][0].update(lines="".join(odd)))).blocks.get("CABINET_FRONT")]
assert [(e.dxftype(), len(e), e.closed) for e in shapes] == [("LWPOLYLINE", 4, True), ("LWPOLYLINE", 3, False), ("LWPOLYLINE", 2, True)], shapes
print("OK: lines, circles and polylines, each in its place")

# 4) a bend keeps its circle: over the edge of the panel, at the handle, wherever it is
for view in VIEWS:
    for e in doc.blocks.get(BLOCKS[view]).query("LWPOLYLINE"):
        for p, q in zip(e.get_points("xyb"), e.get_points("xyb")[1:]):
            assert abs(p[2]) < 0.4143 + 1e-3, f"more than a quarter of a circle: {p}"
plate = doc.blocks.get("CABINET_PLATE")
bracket = next(e for e in plate.query("LWPOLYLINE") if len(e) == 2)
(x1, y1, bulge), (x2, y2, _) = bracket.get_points("xyb")
chord = math.dist((x1, y1), (x2, y2))
# in the mirror (the lock is on the right side) its middle is at 70 from the left, 30 from the top, and it goes against the clock
radius, middle = chord * (1 + bulge ** 2) / (4 * abs(bulge)), ezdxf.math.bulge_center((x1, y1), (x2, y2), bulge)
assert abs(radius - 30) < 0.02 and close(middle, (70, 901 - 30), 0.02), (radius, middle)
assert close((x1, y1, x2, y2), (40, 871, 47.64, 851)), bracket.get_points("xy")
print("OK: a bend is a part of the same circle as before")

# 5) the panel is in it: as one block, without tags and sizes, so that nobody counts its parts twice
small = [e for e in plate.query("INSERT")]
assert [e.dxf.name for e in small] == ["PANEL"] and close(small[0].dxf.insert.vec2, (25, 901 - 50 - 800))
panel = doc.blocks.get("PANEL")
counted = {space: Counter(e.dxf.name for e in space.query("INSERT") if e.dxf.name.startswith("EQ_")) for space in (msp, panel)}
assert counted[msp] == counted[panel] == {"EQ_relay": 1, "EQ_box": 1, "EQ_term": 3}, counted
texts = {space: Counter(e.dxf.text for e in space.query("TEXT")) for space in (msp, panel)}
assert texts[panel] == {"WIRE DUCT 60X60 MM": 1, "WIRE DUCT 40X60 MM": 1, "BOX": 1, "24VDC": 1}, f"the lamp hides the text of the top duct: {texts[panel]}"
assert {"K1": 1, "X1": 1, "X3": 1, "200": 1, "550": 1, "800": 1, "WIRE DUCT 40X60 MM": 2}.items() <= texts[msp].items(), texts[msp]
assert not panel.query('LINE[layer!="DIN_RAIL"]'), "no sizes beside the small one"
print("OK: the panel inside is one block, and only the large one has tags and sizes")

# 6) in front of the panel: the lamp and the switch hide what is behind them
order = [(e.dxftype(), e.dxf.layer) for e in plate]
masks = [i for i, (kind, _) in enumerate(order) if kind == "WIPEOUT"]
assert len(masks) == 2 and order.index(("INSERT", "0")) < masks[0], "drawn after the panel"
for mask, f in zip(plate.query("WIPEOUT"), VIEWS["inner"]["front"]):
    a, box = f["area"], bbox.extents([mask], fast=True)
    assert close((box.extmin.x, box.extmax.y, box.size.x, box.size.y), (a["x"], 901 - a["y"], a["w"], a["h"])), (box, a)
    assert mask.dxf.layer == "CABINET"
for i, f in zip(masks, VIEWS["inner"]["front"]):  # its own lines come right after it
    lines = f["lines"].count("M")
    assert lines >= 4 and all(layer == "CABINET" and kind in ("LINE", "LWPOLYLINE", "CIRCLE") for kind, layer in order[i + 1:i + 1 + lines]), order[i:]
name = next(t for t in plate.query("TEXT"))
assert name.dxf.text == "LED T5" and close(name.get_placement()[1].vec2, (300, 901 - 63.73)) and abs(name.dxf.height - 16 * CAP) < 1e-6
assert len(doc.blocks.get("CABINET_INNER").query("WIPEOUT")) == 1, "the switch is on the second door, too"
print("OK: lamp and switch lie in front of the panel")

# 7) the nuts: short lines on their own layer, grey. In front of the parts, and one block at the large panel
rings = doc.blocks.get("NUTS")
assert {(e.dxftype(), e.dxf.layer) for e in rings} == {("LWPOLYLINE", "NUTS")} and doc.layers.get("NUTS").dxf.color == 8
assert len(panel.query('LWPOLYLINE[layer=="NUTS"]')) == CABINET["views"][2]["panel"]["nuts"].count("M")
for e in rings:
    (x1, y1, bulge), (x2, y2, _) = e.get_points("xyb")
    cx, cy = ezdxf.math.bulge_center((x1, y1), (x2, y2), bulge)
    assert any(close((cx, cy), (x, y), 0.05) for x in (20, 530) for y in (13, 787)), (cx, cy)
assert close(inserts["NUTS"].dxf.insert.vec2, (0, 0))
print("OK: the nuts are rings of short lines")

# 8) sizes, titles and spec lines: large enough on the paper, bold where the PDF is bold, and the spec lines all in one font
for t in CABINET["texts"]:
    e = next(e for e in msp.query("TEXT") if e.dxf.text == t["text"] and close(e.get_placement()[1].vec2, (t["x"], PLATE_H - t["y"])))
    assert abs(e.dxf.height - t["em"] * CAP) < 1e-6 and round(e.dxf.rotation) % 360 == -(t.get("turn") or 0) % 360
    assert e.dxf.style == ("THAI" if t.get("thai") else "ARIAL_BOLD" if t.get("bold") else "ARIAL") and e.dxf.halign == (1 if t["anchor"] == "middle" else 0)
SPEC = {t["text"] for t in CABINET["texts"] if t.get("thai")}
assert SPEC == {"- สี RAL 7032", "- Electro Galvanized Coated", "- เหล็กหนา 1.4 mm.", "- ขนาด 600 × 900 × 250 mm."}
assert doc.styles.get("ARIAL_BOLD").dxf.font == "arialbd.ttf"
sizes = [e for e in msp.query("LINE") if e.dxf.start.x < -100 or e.dxf.end.x < -100]
assert len(sizes) == CABINET["lines"].count("M") == 15 and {e.dxf.layer for e in sizes} == {"TEXT"}
print("OK: the sizes and the titles")

# 9) each tab shows its drawing at the scale of the PDF, at the same place of the paper, and nothing of the other one
for sheet in CABINET["sheets"]:
    layout = doc.layouts.get(sheet["tab"])
    window = [v for v in layout.query("VIEWPORT") if v.dxf.id != 1]
    assert len(window) == 1
    vp, a, n = window[0].dxf, sheet["area"], sheet["n"]
    assert abs(vp.view_height / vp.height - n) < 1e-9 and close((vp.width * n, vp.height * n), (a["w"], a["h"]))
    assert close(tuple(vp.view_center_point)[:2], (a["x"] + a["w"] / 2, PLATE_H - a["y"] - a["h"] / 2)) and close((vp.center.x, 297 - vp.center.y), (sheet["x"], sheet["y"]))
    assert (layout.dxf.paper_width, layout.dxf.paper_height) == (420, 297)
    cells = [e.dxf.text for e in layout.query("TEXT")]
    assert f"1:{n}" in cells and sheet["sheet_no"] in cells and (not sheet["remark"] or sheet["remark"] in cells), cells
first = doc.viewports.get("*Active")[0].dxf
for sheet in CABINET["sheets"]:
    a = sheet["area"]
    assert abs(first.center.x - a["x"] - a["w"] / 2) + a["w"] / 2 <= 0.8 * first.height + 1 and abs(first.center.y - PLATE_H + a["y"] + a["h"] / 2) + a["h"] / 2 <= first.height / 2 + 1, "all of it is seen when the file opens"
frames = doc.layers.get("VIEWPORTS")
assert frames.dxf.plot == 0 and all(v.dxf.layer == "VIEWPORTS" for t in ("CABINET", "PANEL") for v in doc.layouts.get(t).query("VIEWPORT")), "the frame of a window isn't printed"
assert "1 OF 2" not in [e.dxf.text for e in doc.layouts.get("BOM").query("TEXT")]
print("OK: both sheets show their drawing, at the scale and the place of the PDF")

# 10) Thai letters have a font that has them, everywhere; the rest stays Arial
for layout in doc.layouts:
    for e in layout.query("TEXT"):
        thai = any("\u0e00" <= c <= "\u0e7f" for c in e.dxf.text)
        assert (e.dxf.style == "THAI") == (thai or e.dxf.text in SPEC), (layout.name, e.dxf.text, e.dxf.style)  # one that stands beside Thai lines looks like them
assert "ตู้ควบคุม 7" in [e.dxf.text for e in doc.layouts.get("CABINET").query("TEXT")] and doc.styles.get("THAI").dxf.font == "tahoma.ttf"
print("OK: Thai names are in Tahoma")

# 10b) the BOM tab: the cabinet first, then what is on its doors and sides, then the panel. The web has counted, here it is only written
bom = [e.dxf.text for e in doc.layouts.get("BOM").query("TEXT")]
places = [bom.index(t) for t in ("CABINET, 600 × 900 × 250 MM", "FAN WITH COVER, 4 INCH", "HMI, 10.2 INCH", "LIMIT SWITCH", "TERM")]
assert places == sorted(places) and "ผู้ผลิต" in bom and bom.count("PART MISSING FROM THE LIBRARY") == 1, bom
print("OK: the BOM tab has the cabinet, and what somebody typed for it")

# 11) thin lines, as on the PDF: else a side with thousands of lines is one black spot on paper
for layer, thin in dxf_in_cabinet.THIN.items():
    assert layer in ("DOOR_PARTS", "SIDE_PARTS") or doc.layers.get(layer).dxf.lineweight == thin
assert "DOOR_PARTS" not in doc.layers and "SIDE_PARTS" not in doc.layers, "only where there are some"
print("OK: thin lines")

# 11b) what people see of the DIN rails: on a layer of their own, on the large panel and in the plate view, at the same place
def rail_lines(where):
    return sorted(tuple(round(v, 2) for p in (e.dxf.start, e.dxf.end) for v in p.vec2) for e in where.query('LINE[layer=="DIN_RAIL"]'))
assert len(rail_lines(msp)) > 4 and rail_lines(msp) == rail_lines(doc.blocks.get("PANEL")), "both panels have them"
assert len(msp.query('LWPOLYLINE[layer=="DIN_RAIL"]')) == REQUEST["rails"].count("Z"), "and their slots"
bare = built(lambda r: (no_parts(r), r.pop("rails")))
assert "DIN_RAIL" not in bare.layers, "a layout without rails has no layer for them"
print("OK: the DIN rails are on both panels")

# 12) a size that nobody confirmed: longer dashes than the nuts, and the line that says so
note = [e for e in msp.query("TEXT") if e.dxf.text == "LONG DASHES = SIZE NOT CONFIRMED"]
assert len(note) == 2 and sum(close(e.get_placement()[1].vec2, (0, -45)) for e in note) == 1, "under the large panel, and in the title of the plate view"
large = built(lambda r: (no_parts(r), r["cabinet"]["panel"].update(size=0.5, dash=2)))
assert len(doc.blocks.get("EQ_box").query("LINE")) == 20 and len(large.blocks.get("EQ_box").query("LINE")) == 12, "8 mm dashes, and 16 mm ones"
half = {e.dxf.text: e for e in large.modelspace().query("TEXT")}
assert half["800"].dxf.height == half["550"].dxf.height == half["200"].dxf.height == 8
assert [close(half[t].get_placement()[1].vec2, at) for t, at in (("800", (-14, 400)), ("550", (275, -10)), ("200", (550 + 26, 660)))] == [True] * 3
for e in large.blocks.get("EQ_box").query("LINE"):
    assert abs(math.dist(e.dxf.start, e.dxf.end) - 40 / 3) < 0.01, "three dashes and two gaps of 10 mm on 60 mm"
assert [e for e in large.modelspace().query("TEXT") if e.dxf.text == note[0].dxf.text and close(e.get_placement()[1].vec2, (0, -22.5))], "and the line under it"
print("OK: dashes and sizes as large as the scale of the sheet wants")

# 13) mistakes are red in both drawings
mark = {"box": {"x": 100, "y": 100, "w": 40, "h": 40}, "texts": [{"text": "MISSING", "cx": 120, "cy": 120, "em": 6}]}
bad = built(lambda r: (no_parts(r), r["marks"].append(mark)))
for space in (bad.modelspace(), bad.blocks.get("PANEL")):
    assert Counter(e.dxftype() for e in space if e.dxf.layer == "MISTAKE") == {"WIPEOUT": 1, "LWPOLYLINE": 1, "TEXT": 1}
assert bad.layers.get("MISTAKE").dxf.color == 1 and "MISTAKE" not in doc.layers
print("OK: a mistake is red in both")

# 14) an uploaded part keeps its lines, but they are thin, too
source, buf = ezdxf.new("R2018"), io.StringIO()
source.units = ezdxf.units.MM
source.modelspace().add_lwpolyline([(0, 0), (14, 0), (14, 80), (0, 80)], close=True, dxfattribs={"lineweight": 50, "color": 3})
source.write(buf)
upload = dxf_upload.process_upload(buf.getvalue().encode("utf-8"))
part = [e for e in built(lambda r: r["library"]["relay"].update(source="dxf", block_ref=upload["block_ref"])).blocks.get("EQ_relay")]
assert [(e.dxftype(), e.dxf.lineweight, e.dxf.color) for e in part] == [("LWPOLYLINE", dxf_in_cabinet.THIN["EQUIP"], 7)], part
print("OK: the lines of an uploaded part are thin, too")

# 15) through the service. Only the panel: as ever, also when the layout has a cabinet
client = TestClient(app.app)
answer = client.post("/export", json={**REQUEST, "marks": [mark]})
assert answer.status_code == 200 and "CABINET_FRONT" in answer.text and answer.headers["content-type"] == "application/dxf", answer.text[:200]
assert "MISSING" in answer.text and "BILL OF MATERIALS" in answer.text, "with the mistakes and the parts list"
alone = client.post("/export", json={k: v for k, v in REQUEST.items() if k != "cabinet"})
assert alone.status_code == 200 and "CABINET_FRONT" not in alone.text and "NUTS" not in alone.text and "ARIAL_BOLD" not in alone.text
assert ezdxf.read(io.StringIO(alone.text)).layouts.names_in_taborder() == ["Model", "A3 SHEET", "BOM"]
small_scale = client.post("/export", json={**REQUEST, "scale": 0.01})
assert small_scale.status_code == 400 and "real size" in small_scale.json()["detail"]
broken = copy.deepcopy(REQUEST)
broken["cabinet"]["views"][0]["lines"] = "M0 0H600V901H0Z"
logging.disable(logging.CRITICAL)  # its log would look like a failed test
answer = client.post("/export", json=broken)
assert answer.status_code == 500 and answer.json()["detail"] == "The DXF couldn't be put together (ValueError).", "never a wrong drawing, and never the text of a mistake"
print("OK: /export gives the cabinet only when the web sends it")

# 16) parts on the doors, fans and filters: each hides what is behind it, then come its lines, and the texts of a door come last
full = built()
for layer in ("DOOR_PARTS", "SIDE_PARTS"):
    assert full.layers.get(layer).dxf.lineweight == 13 and full.layers.get(layer).dxf.color == 7
only_fans = built(lambda r: [view.pop("door", None) for view in r["cabinet"]["views"] if view["view"] not in ("left", "right")])
assert "SIDE_PARTS" in only_fans.layers and "DOOR_PARTS" not in only_fans.layers
seen = Counter()
for view, v in VIEWS.items():
    old, block = len(doc.blocks.get(BLOCKS[view])), full.blocks.get(BLOCKS[view])
    layer = "SIDE_PARTS" if view in ("left", "right") else "DOOR_PARTS"
    entities = list(block)[old:]  # what is new stands behind all the rest, so it is in front of it
    for thing in v.get("door", []):
        if "text" in thing:
            e = entities.pop(0)
            thai, bold = any("\u0e00" <= c <= "\u0e7f" for c in thing["text"]), bool(thing.get("bold"))
            assert e.dxftype() == "TEXT" and e.dxf.text == thing["text"] and e.dxf.style == {(0, 0): "ARIAL", (0, 1): "ARIAL_BOLD", (1, 1): "THAI_BOLD"}[thai, bold], (e.dxf.text, e.dxf.style)
            assert close(e.get_placement()[1].vec2, (thing["x"], v["height"] - thing["y"])) and abs(e.dxf.height - thing["em"] * CAP) < 1e-6 and e.dxf.halign == 1
            seen["text"] += 1
            continue
        a = (thing.get("red") or {}).get("box") or thing["area"]
        mask = entities.pop(0)
        box = bbox.extents([mask], fast=True)
        assert mask.dxftype() == "WIPEOUT" and close((box.extmin.x, box.extmax.y, box.size.x, box.size.y), (a["x"], v["height"] - a["y"], a["w"], a["h"]))
        if thing.get("red"):
            assert [(e.dxftype(), e.dxf.layer) for e in (mask, *entities[:4])] == [("WIPEOUT", "MISTAKE"), ("LWPOLYLINE", "MISTAKE")] + [("TEXT", "MISTAKE")] * 3
            assert [e.dxf.text for e in entities[1:4]] == ["X9", "PART", "MISSING"]
            del entities[:4]
            seen["red"] += 1
        elif thing.get("lib_key"):
            e = entities.pop(0)
            assert (e.dxftype(), e.dxf.name) == ("INSERT", f"EQ_{thing['lib_key']}") and mask.dxf.layer == layer
            assert close(e.dxf.insert.vec2, (a["x"], v["height"] - a["y"] - a["h"])), "its lower left corner"
            if thing["lib_key"] == "box":  # a custom part has its name in it
                assert entities.pop(0).dxf.text == "BOX"
            seen["block"] += 1
        else:
            count = thing["lines"].count("M")
            assert count and all(e.dxf.layer == layer for e in (mask, *entities[:count]))
            around = bbox.extents(entities[:count], fast=False)
            assert around.extmin.x >= a["x"] - 0.02 and around.extmax.x <= a["x"] + a["w"] + 0.02 and around.extmax.y <= v["height"] - a["y"] + 0.02 and around.extmin.y >= v["height"] - a["y"] - a["h"] - 0.02
            del entities[:count]
            seen["lines"] += 1
    assert not entities, f"{view}: {entities}"
assert seen == {"lines": 4 + 2 + 4 + 3, "block": 1 + 1 + 1, "red": 1, "text": 10 + 7 + 3}, seen
assert [[e.dxf.text for e in full.blocks.get(name).query("TEXT")] for name in ("CABINET_LEFT", "CABINET_RIGHT")] == [["FILTER 4 in."], ["FAN 4 in.", "FILTER 4 in."]], "each side has its own"
assert full.styles.get("THAI_BOLD").dxf.font == "tahomabd.ttf"
assert Counter(e.dxf.name for e in full.modelspace().query("INSERT") if e.dxf.name.startswith("EQ_")) == counted[msp], "on the drawing of the panel nothing is new"
print("OK: the parts on the doors, the fans and the filters are where the web wants them, in front of the cabinet")
print("ALL ASSERTIONS PASSED")
