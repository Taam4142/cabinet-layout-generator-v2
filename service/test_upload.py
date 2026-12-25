"""What POST /upload says about a file that can't be used (runs locally AND in CI: python test_upload.py).

The text goes to the screen as it is, so it must not hold a path or an exception text; and
such a file must not stay in the store. Also: a store that doesn't answer is not "missing".
"""
from __future__ import annotations

import io
import tempfile
from pathlib import Path

import ezdxf
import httpx
from ezdxf import bbox
from fastapi.testclient import TestClient

import dxf_build
import store
from app import STORE_AWAY, app

client = TestClient(app)
store._CACHE_DIR = Path(tempfile.mkdtemp())  # a store of its own: the other harnesses may run at the same time


def _send(data: bytes, name: str = "part.dxf"):
    return client.post("/upload", files={"file": (name, data)})


def _dxf(draw) -> bytes:
    doc = ezdxf.new("R2018")
    doc.header["$INSUNITS"] = 4
    draw(doc)
    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")


def _kept() -> set[str]:
    return {p.name for p in store._CACHE_DIR.iterdir()}


GOOD = _dxf(lambda d: d.modelspace().add_circle((0, 0), 10))
before = _kept()
for what, name, data, status, words in [
    ("a text file", "part.dxf", b"hello, this is not a drawing", 422, "can't be read as DXF"),
    ("a DXF cut in half", "part.dxf", GOOD[: len(GOOD) // 2], 422, "can't be read as DXF"),
    ("nothing at all", "part.dxf", b"", 422, "can't be read as DXF"),
    ("a renamed DWG", "part.dxf", b"AC1032" + bytes(200), 422, "This is a DWG file"),
    ("another ending", "part.dwg", b"AC1032", 400, "not a .dxf file"),
    ("empty model space", "part.dxf", _dxf(lambda d: d.layout("Layout1").add_circle((0, 0), 10)), 422, "nothing to see"),
]:
    r = _send(data, name)
    text = r.json()["detail"]
    assert r.status_code == status and words in text, (what, r.status_code, text)
    for secret in ("/tmp", "\\", ".dxf'", "Error", "Traceback"):
        assert secret not in text, (what, text)
    print(f"OK: {what} -> {status} {text}")
assert _kept() == before, "a file that can't be used must not stay in the store"
print("OK: none of them stays in the store")

r = _send(GOOD)
assert r.status_code == 200 and r.json()["width_mm"] == 20, r.text
good_id = r.json()["block_ref"]
assert store.path(good_id).read_bytes() == GOOD, "the store keeps the file as it came"
print("OK: a real part is measured and kept")

# a drawing in inches: flagged, and converted only when the engineer says so
def _inch(d):
    d.header["$INSUNITS"] = 1
    sub = d.blocks.new("SCREW")
    sub.add_circle((0, 0), 0.1, dxfattribs={"color": 2})
    m = d.modelspace()
    m.add_lwpolyline([(0, -1), (1.42, -1), (1.42, 2.54), (0, 2.54)], close=True, dxfattribs={"color": 1})
    m.add_blockref("SCREW", (0.5, 0.5))
    m.add_text("24V", height=0.2, dxfattribs={"color": 3}).set_placement((0.2, 1))


INCH = _dxf(_inch)
r = _send(INCH).json()
assert (r["width_mm"], r["height_mm"], r["units"], r["units_confirmed"]) == (1.42, 3.54, "inches", False), r
assert store.path(r["block_ref"]).read_bytes() == INCH, "nothing is converted by itself"
r = client.post("/upload", files={"file": ("part.dxf", INCH)}, data={"to_mm": "25.4"}).json()
assert (r["width_mm"], r["height_mm"], r["units"], r["units_confirmed"]) == (36.068, 89.916, "mm", True), r
assert abs(r["rail_offset_mm"] - 2.54 * 25.4) < 1e-6 and r["rail_from_origin"], "the rail line (0,0) is still the rail line"
_mm = ezdxf.readfile(store.path(r["block_ref"]))
assert _mm.header["$INSUNITS"] == 4 and not _mm.audit().errors
again = client.post("/upload", files={"file": ("part.dxf", store.path(r["block_ref"]).read_bytes())}, data={"to_mm": "10"}).json()
assert again["width_mm"] == 360.68, "a converted file can be converted again"
assert client.post("/upload", files={"file": ("part.dxf", INCH)}, data={"to_mm": "0"}).status_code == 422
print("OK: a drawing in inches is flagged, and becomes mm when the engineer says so")

# ... and the export draws it in its real size, all of it black
_lib = {"p": {"lib_key": "p", "name": "PLC", "source": "dxf", "width_mm": r["width_mm"], "height_mm": r["height_mm"], "block_ref": r["block_ref"]}}
_model = {"project": {"name": "x"}, "plate": {"origin": "top_left", "width_mm": 400, "height_mm": 300}, "ducts": [], "groups": [], "labels": [],
          "elements": [{"id": "e1", "lib_key": "p", "tag": "", "x_mm": 50, "y_mm": 100, "rot_deg": 0}]}
out = dxf_build.assemble(_model, _lib, 1.0)
_box = bbox.extents([e for e in out.modelspace() if e.dxftype() == "INSERT"], fast=False)
assert all(abs(a - b) < 0.01 for a, b in zip((_box.extmin.x, _box.extmin.y, _box.size.x, _box.size.y), (50, 300 - 100 - 89.916, 36.068, 89.916))), _box
assert len([b for b in out.blocks if b.name.startswith(("PART_", "SCREW"))]) == 2, "both blocks came along"
for b in out.blocks:
    if b.name.startswith(("EQ_", "PART_", "SCREW")):
        assert all(e.dxf.color == dxf_build.MONO for e in b), (b.name, [(e.dxftype(), e.dxf.color) for e in b])
assert not out.audit().errors
print("OK: the export draws it in real mm, at its place, black in every block")

# Storage as the deployed service has it, played by a stand-in
answer = {"status": 200, "body": b"", "down": False}


def _storage(method, url, **_):
    if answer["down"]:
        raise httpx.ConnectTimeout("no answer")
    return httpx.Response(answer["status"], content=answer["body"], request=httpx.Request(method, url))


store._STORAGE, store.httpx.request = True, _storage
EXPORT = {"library": {"p": {"lib_key": "p", "name": "PLC", "source": "dxf", "width_mm": 20, "height_mm": 20, "block_ref": "gone"}},
          "model": {"project": {"name": "x"}, "plate": {"origin": "top_left", "width_mm": 100, "height_mm": 100}, "ducts": [], "groups": [], "labels": [],
                    "elements": [{"id": "e1", "lib_key": "p", "tag": "", "x_mm": 0, "y_mm": 0, "rot_deg": 0}]}}
for what, now, status, words in [
    ("404", {"status": 404}, 422, "(block gone) is not on the server"),
    ("400 that means 404", {"status": 400, "body": b'{"statusCode":"404","error":"not_found"}'}, 422, "(block gone) is not on the server"),
    ("500", {"status": 500}, 503, STORE_AWAY),
    ("wrong key", {"status": 400, "body": b'{"statusCode":"403","error":"Unauthorized"}'}, 503, STORE_AWAY),
    ("no answer", {"down": True}, 503, STORE_AWAY),
]:
    answer.update(status=200, body=b"", down=False)
    answer.update(now)
    r = client.post("/export", json=EXPORT)
    assert r.status_code == status and words in r.json()["detail"], (what, r.status_code, r.text)
    assert client.get("/block/gone").status_code == (404 if status == 422 else 503), what
print("OK: 'not there' and 'no answer' of the store are told apart")

answer.update(status=500, body=b"", down=False)
before = _kept()
r = _send(GOOD)
assert r.status_code == 503 and r.json()["detail"] == STORE_AWAY and _kept() == before, r.text
print("OK: a part that couldn't be stored for good is refused, not kept until the next restart")

print("ALL UPLOAD ASSERTIONS PASSED")
