"""What POST /cabinet reads out of the drawing of a cabinet (runs locally AND in CI: python test_cabinet.py).

The drawing is invented: the cabinet EX-06 of web/src/model/cabinet.example.ts, drawn the way makers do it, with a
sheet frame, a title block, titles, dimensions, a logo, blocks, lines that are drawn twice, and hidden layers. The answer
must be web/src/model/cabinetDrawing.example.json, and cabinetFinder.test.ts finds the same cabinet in that file again.
After a wanted change of the answer: python test_cabinet.py --write
"""
from __future__ import annotations

import inspect
import io
import json
import math
import os
import re
import sys
import tempfile
from pathlib import Path

import ezdxf
from fastapi.testclient import TestClient

import app as service
import dxf_cabinet
import store
from auth import require_user

EXAMPLE = Path(__file__).parent.parent / "web" / "src" / "model" / "cabinetDrawing.example.json"
client = TestClient(service.app)
store._CACHE_DIR = Path(tempfile.mkdtemp())


def _dxf(draw, units: int = 4) -> bytes:
    doc = ezdxf.new("R2018")
    doc.header["$INSUNITS"] = units
    draw(doc)
    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")


def _send(data: bytes, name: str = "EX-06.dxf"):
    return client.post("/cabinet", files={"file": (name, data)})


def _read(draw, units: int = 4) -> dict:
    r = _send(_dxf(draw, units))
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- the invented cabinet

def _box(where, x, y, w, h, **more):
    where.add_lwpolyline([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], close=True, **more)


def _ex06(doc):
    m = doc.modelspace()
    lock = doc.blocks.new("LOCK")  # a circle, a half circle on the left side, and a slot
    lock.add_circle((0, 0), 13)
    lock.add_arc((0, 0), 8, 90, 270)
    lock.add_line((-3, 0), (3, 0))
    nut = doc.blocks.new("NUT")
    nut.add_circle((0, 0), 7)
    nut.add_circle((0, 0), 4)
    nut.add_lwpolyline([(6 * math.cos(math.radians(a)), 6 * math.sin(math.radians(a))) for a in range(0, 360, 60)], close=True)

    def body(x, w=600):  # four loose lines, and two of them a second time, the other way round
        for p, q in [((0, 0), (w, 0)), ((w, 0), (w, -901)), ((w, -901), (0, -901)), ((0, -901), (0, 0)), ((w, 0), (0, 0)), ((0, 0), (0, -901))]:
            m.add_line((x + p[0], p[1]), (x + q[0], q[1]))

    # front: a roof that sticks out, a window with round corners, two locks (one is mirrored), a logo, and a line to a note
    body(0)
    _box(m, -10, 0, 620, 20)
    m.add_lwpolyline([(150, -230, 0, 0, 0), (450, -230, 0, 0, -0.41421356), (470, -250, 0, 0, 0), (470, -650, 0, 0, -0.41421356), (450, -670, 0, 0, 0),
                      (150, -670, 0, 0, -0.41421356), (130, -650, 0, 0, 0), (130, -250, 0, 0, -0.41421356)], close=True)
    m.add_blockref("LOCK", (50, -120))
    m.add_blockref("LOCK", (50, -780), dxfattribs={"xscale": -1})
    logo = doc.blocks.new("LOGO")
    logo.add_ellipse((25, -10), major_axis=(25, 0), ratio=0.4)
    for i in range(32):
        logo.add_line((8 + i, -14), (8.5 + i, -6))
    logo.add_hatch().paths.add_polyline_path([(8, -14), (40, -14), (40, -6), (8, -6)])
    m.add_blockref("LOGO", (20, -22))
    m.add_line((590, -300), (760, -200))
    m.add_line((760, -200), (930, -200))
    m.add_text("LOCK, SEE DETAIL A", height=12).set_placement((770, -195))

    # a second door, and behind it the inside: the panel with its bent edge, and four nuts
    body(1100)
    _box(m, 1130, -861, 540, 820)
    m.add_blockref("LOCK", (1160, -450))
    body(2200)
    _box(m, 2225, -850, 550, 800)
    _box(m, 2227, -848, 546, 796)
    for x, y in [(20, 13), (530, 13), (20, 787), (530, 787)]:
        m.add_blockref("NUT", (2225 + x, -50 - y))

    # the side, with a handle
    body(3300, 250)
    m.add_line((3322, 0), (3322, -901))
    _box(m, 3275, -480, 25, 60)

    # what isn't needed: from above, a section, the frame of the sheet, the title block, and a line that somebody forgot
    _box(m, 0, 300, 600, 250)
    _box(m, -900, -901, 250, 901)
    _box(m, -1200, -1500, 5000, 2300)
    _box(m, 3000, -1500, 800, 200)
    m.add_line((19000, -9000), (19002, -9000))

    m.add_mtext("{\\LFront view\\l}", {"char_height": 25, "attachment_point": 5}).set_location((300, -960))
    m.add_mtext("{\\LFront inner view-1\\l}", {"char_height": 25, "attachment_point": 1}).set_location((1250, -947))
    m.add_text("Front inner view-2", height=25, dxfattribs={"halign": 1, "valign": 0}).set_placement((2500, -975), align=ezdxf.enums.TextEntityAlignment.CENTER)
    m.add_text("Side view", height=25).set_placement((3350, -970))
    m.add_text("Top view", height=25).set_placement((220, 240))
    m.add_text("SECTION A-A", height=25).set_placement((-860, -970))
    m.add_mtext("ACME CABINETS\\PEX-06\\PW600 x H900 x D250", {"char_height": 20, "attachment_point": 4}).set_location((3040, -1400))

    # the maker's dimensions: one is typed, one is in a block, one is askew and says nothing about width or height
    m.add_linear_dim(base=(0, -1100), p1=(0, -901), p2=(600, -901))
    m.add_linear_dim(base=(700, 0), p1=(600, 0), p2=(600, -901), angle=90, text="900")
    dims = doc.blocks.new("DIMS")
    dims.add_linear_dim(base=(0, 60), p1=(0, 0), p2=(550, 0))
    dims.add_linear_dim(base=(-80, 0), p1=(0, 0), p2=(0, -800), angle=90)
    m.add_blockref("DIMS", (2225, -50))
    m.add_aligned_dim(p1=(3300, -901), p2=(3550, -901), distance=-60)
    m.add_aligned_dim(p1=(2225, -50), p2=(2775, -850), distance=20)

    # none of this is printed, so none of it may come back
    for name, how in (("OFF", "off"), ("FROZEN", "freeze")):
        getattr(doc.layers.add(name), how)()
        _box(m, -300, -1200, 1300, 1400, dxfattribs={"layer": name})
    doc.layers.add("Notes").dxf.plot = 0
    m.add_line((0, -500), (4000, -500), dxfattribs={"layer": "NOTES"})
    m.add_circle((300, -450), 400, dxfattribs={"invisible": 1})


r = _send(_dxf(_ex06))
assert r.status_code == 200, r.text
got = r.json()
if "--write" in sys.argv:
    EXAMPLE.write_text(json.dumps(got, indent=1) + "\n", encoding="utf-8", newline="\n")
    print("written:", EXAMPLE)
assert got == json.loads(EXAMPLE.read_text(encoding="utf-8")), "another answer than before: if that is wanted, run it with --write"
assert not list(store._CACHE_DIR.iterdir()), "nothing of a cabinet is kept on the service"
print(f"OK: the invented cabinet: {len(got['lines'])} lines, {len(got['texts'])} texts, {len(got['dimensions'])} dimensions, nothing kept")

# only path data goes to the web, in the form that a cabinet is stored in (cabinet.ts `readPictures`)
num = r"-?\d+(\.\d+)?"
assert all(re.fullmatch(rf"M{num} {num}(L{num} {num}|A{num} {num} 0 0 [01] {num} {num})+Z?", d) for d in got["lines"]), got["lines"]
assert len(set(got["lines"])) == len(got["lines"]), "a line that is drawn twice comes once"
print("OK: nothing but path data, and every line once")


# ---------------------------------------------------------------- the single rules

def _circle(m):
    m.add_line((0, 0), (100, 0))
    m.add_circle((50, 0), 30)


assert _read(lambda d: _circle(d.modelspace()))["lines"] == [
    "M0 30L100 30", "M80 30A30 30 0 0 0 50 0A30 30 0 0 0 20 30A30 30 0 0 0 50 60A30 30 0 0 0 80 30Z"]


def _mirrored(d):
    b = d.blocks.new("B")
    b.add_arc((0, 0), 10, 0, 90)
    b.add_lwpolyline([(0, 0, 0, 0, 1), (20, 0, 0, 0, 0)])  # half a circle: more than 90 degrees, so two arcs
    d.modelspace().add_blockref("B", (0, 0), dxfattribs={"xscale": -1})


assert _read(_mirrored)["lines"] == ["M10 10A10 10 0 0 1 20 0", "M20 10A10 10 0 0 1 10 20A10 10 0 0 1 0 10"]
print("OK: circles and bends stay exact, mirrored ones too")


def _dims(d):
    m = d.modelspace()
    m.add_line((0, 0), (80, 0))
    m.add_linear_dim(base=(0, 9), p1=(0, 0), p2=(80, 0), override={"dimlfac": 10}).commit()
    m.add_linear_dim(base=(0, 9), p1=(0, 0), p2=(80, 0), text="W = <>")
    m.add_linear_dim(base=(0, 9), p1=(0, 0), p2=(80, 0), text="812,5 mm")
    m.add_radius_dim(center=(0, 0), radius=5, angle=45)


r = _read(_dims, 1)
assert [d["says"] for d in r["dimensions"]] == [800, 80, 812.5] and r["units"] == "inches", r
print("OK: a dimension says what the maker measured or typed")


def _strange(d):
    m = d.modelspace()
    m.add_line((0, 0), (80, 0))
    m.add_blockref("NOT THERE", (0, 0))
    b = d.blocks.new("A")
    b.add_blockref("A", (1, 1))
    m.add_blockref("A", (0, 0))
    m.add_3dface([(0, 0), (9, 0), (9, 9), (0, 9)])
    m.add_point((3, 3))
    # these don't count: the tip of an arrow is no line, and a dimension without the place of its text can still be read
    m.add_solid([(0, 0), (1, 0), (0, 1)])
    d.blocks.new("C").add_linear_dim(base=(0, 9), p1=(0, 0), p2=(80, 0))
    m.add_blockref("C", (0, 0))


r = _send(_dxf(_strange).replace(b"\nPOINT\n", b"\nMAGIC\n"))
assert r.status_code == 200 and r.json()["lines"] == ["M0 0L80 0"] and r.json()["unread"] == 4, r.text
assert [d["says"] for d in r.json()["dimensions"]] == [80], r.text
print("OK: what can't be read is counted, and the rest still comes")


def _too_much(d):
    d.blocks.new("ONE").add_line((0, 0), (1, 1))
    d.modelspace().add_blockref("ONE", (0, 0), dxfattribs={"row_count": 300, "column_count": 300, "row_spacing": 2, "column_spacing": 2})


GOOD = _dxf(lambda d: _circle(d.modelspace()))
for what, name, data, status, words in [
    ("a text file", "a.dxf", b"hello, this is not a drawing", 422, "can't be read as DXF"),
    ("a renamed DWG", "a.dxf", b"AC1032" + bytes(200), 422, "This is a DWG file"),
    ("another ending", "a.pdf", b"%PDF", 400, "not a .dxf file"),
    ("empty model space", "a.dxf", _dxf(lambda d: d.layout("Layout1").add_circle((0, 0), 10)), 422, "nothing to see"),
    ("only a text", "a.dxf", _dxf(lambda d: d.modelspace().add_text("EX-06")), 422, "nothing to see"),
    ("180,000 things in a small file", "a.dxf", _dxf(_too_much), 422, "more than 100,000"),
    ("more than 20 MB", "a.dxf", bytes(service.MAX_UPLOAD_BYTES + 1), 413, "bigger than 20 MB"),
]:
    r = _send(data, name)
    text = r.json()["detail"]
    assert r.status_code == status and words in text, (what, r.status_code, text)
    for secret in ("/tmp", "\\", ".dxf'", "Error", "Traceback"):
        assert secret not in text, (what, text)
    print(f"OK: {what} -> {status} {text}")

real, dxf_cabinet.read_cabinet = dxf_cabinet.read_cabinet, lambda data: 1 / 0
r = _send(GOOD)
dxf_cabinet.read_cabinet = real
assert r.status_code == 500 and r.json()["detail"] == "This drawing couldn't be read (ZeroDivisionError).", r.text
assert _send(GOOD).status_code == 200, "after a failure the next one must not wait for ever"
print("OK: a mistake of our own is a clean answer, and the next drawing works")

# somebody else must be able to work while a big drawing is read, and nobody gets in without signing in
assert not inspect.iscoroutinefunction(service.cabinet)
os.environ["SUPABASE_JWT_SECRET"] = "only-for-this-test"
assert _send(GOOD).status_code == 401 and inspect.signature(service.cabinet).parameters["_user"].default.dependency is require_user
del os.environ["SUPABASE_JWT_SECRET"]
print("OK: only for people who are signed in")
