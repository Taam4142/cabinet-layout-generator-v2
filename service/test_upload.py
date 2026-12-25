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
from fastapi.testclient import TestClient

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
