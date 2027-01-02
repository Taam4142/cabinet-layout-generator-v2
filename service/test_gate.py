"""Verification harness for the door of the service (runs locally AND in CI: python test_gate.py).

Nothing of a request may be read before its sender is known and its size is fine. And what comes in must not keep the
service busy for everybody else.
"""
from __future__ import annotations

import asyncio
import io
import json
import os
import tempfile
import time
from pathlib import Path

import ezdxf
import jwt
from fastapi.testclient import TestClient

import dxf_build
import dxf_upload
import store
from app import MAX_EXPORT_BYTES, MAX_UPLOAD_BYTES, app
from gate import MB

store._CACHE_DIR = Path(tempfile.mkdtemp())
SECRET = "only-for-this-test-only-for-this-test"
for name in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY", "REQUIRE_AUTH"):
    os.environ.pop(name, None)
os.environ["SUPABASE_JWT_SECRET"] = SECRET
ME = {"Authorization": "Bearer " + jwt.encode({"sub": "u", "aud": "authenticated", "exp": int(time.time()) + 600}, SECRET, algorithm="HS256")}


def ask(method: str, path: str, headers: dict[str, str], pieces: int = 1, piece: bytes = b"") -> tuple[int, str, int]:
    """Straight to the app, as a server does it. -> status, what it says, how often it asked for a piece of the body."""
    asked, out = 0, []

    async def receive():
        nonlocal asked
        asked += 1
        return {"type": "http.request", "body": piece, "more_body": asked < pieces}

    async def send(message):
        out.append(message)

    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "path": path, "raw_path": path.encode(),
             "query_string": b"", "scheme": "http", "server": ("x", 80), "client": ("y", 1), "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()]}
    asyncio.run(app(scope, receive, send))
    body = b"".join(m.get("body", b"") for m in out[1:])
    return out[0]["status"], json.loads(body).get("detail", "") if body[:1] == b"{" else "", asked


# 1) without a sign-in: no, and nothing is read. New endpoints are behind the door, too
routes = [(m, r.path.replace("{block_id}", "abc")) for r in app.routes for m in r.methods if r.path != "/health" and m != "HEAD"]
assert {p for _, p in routes} == {"/upload", "/cabinet", "/export", "/block/abc"}, routes
for method, path in [*routes, ("POST", "/new"), ("GET", "/docs"), ("GET", "/openapi.json"), ("GET", "/health/"), ("POST", "//export")]:
    assert ask(method, path, {"Content-Length": "5"})[::2] == (401, 0), path
print("OK: nothing is read before the sign-in")

# 2) with one: not more than there may be, and a size has to be said
for path, most in [("/upload", MAX_UPLOAD_BYTES), ("/cabinet", MAX_UPLOAD_BYTES), ("/export", MAX_EXPORT_BYTES), ("/block/abc", 0), ("/new", 0)]:
    status, words, asked = ask("POST", path, {**ME, "Content-Length": str(most + 2 * MB)})
    assert (status, asked) == (413, 0) and words, (path, status, words)
# without a size it is counted: a megabyte more than there may be, and no more is read
for path, most, kind in [("/upload", MAX_UPLOAD_BYTES + MB, "multipart/form-data; boundary=x"), ("/export", MAX_EXPORT_BYTES, "application/json")]:
    status, words, asked = ask("POST", path, {**ME, "Transfer-Encoding": "chunked", "Content-Type": kind}, 500, b"--x\r\n" + b" " * (MB - 5))
    assert status in (400, 413) and asked <= most // MB + 1, (path, status, words, asked)
whole = json.dumps({"model": {"project": {"name": "x"}, "plate": {"width_mm": 9, "height_mm": 9}}, "library": {}}).encode()
assert ask("POST", "/export", {**ME, "Transfer-Encoding": "chunked", "Content-Type": "application/json"}, 1, whole)[0] == 200
assert ask("GET", "/docs", ME)[0] == ask("GET", "/openapi.json", ME)[0] == 404
print("OK: too much -> no, before it is read; without a size it is counted")

# 3) the browser has to be allowed to show a "no"; and the questions that it asks before are open
client = TestClient(app)
origin = {"Origin": "http://localhost:5180"}
r = client.post("/export", json={}, headers=origin)
assert r.status_code == 401 and r.headers["access-control-allow-origin"] == origin["Origin"], r.headers
assert client.options("/export", headers={**origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization"}).status_code == 200
assert client.get("/health").status_code == 200
print("OK: a refusal has the CORS headers, /health is open")


# 4) blocks inside blocks: a small file with a million lines
def nested(deep: int, insert=lambda block, name: [block.add_blockref(name, (k, 0)) for k in range(10)]) -> bytes:
    doc = ezdxf.new()
    doc.blocks.new("B0").add_line((0, 0), (1, 1))
    for i in range(1, deep + 1):
        insert(doc.blocks.new(f"B{i}"), f"B{i - 1}")
    doc.modelspace().add_blockref(f"B{deep}", (0, 0))
    out = io.StringIO()
    doc.write(out)
    return out.getvalue().encode()


def upload(data: bytes):
    start = time.monotonic()
    r = client.post("/upload", files={"file": ("a.dxf", data)}, headers=ME)
    assert time.monotonic() - start < 20, "this must not take long"
    return r


for data in (nested(6), nested(400), nested(1, lambda block, name: block.add_blockref(name, (0, 0), dxfattribs={"row_count": 1000, "column_count": 1000, "row_spacing": 1, "column_spacing": 1}))):
    r = upload(data)
    assert r.status_code == 422 and "more than 20,000 lines" in r.json()["detail"], r.text
assert upload(nested(2)).status_code == 200
doc = ezdxf.new()
doc.blocks.new("A").add_blockref("B", (0, 0))
doc.blocks.new("B").add_blockref("A", (0, 0))
doc.modelspace().add_blockref("A", (0, 0))
assert dxf_upload.how_many(doc) == 3  # inside each other: counted once
print("OK: blocks inside blocks are counted, not drawn")

# … and a dashed line of a thousand kilometres
doc = ezdxf.new(setup=True)
doc.modelspace().add_line((0, 0), (1e9, 1e9), dxfattribs={"linetype": "DASHED", "ltscale": 0.01})
out = io.StringIO()
doc.write(out)
assert upload(out.getvalue().encode()).status_code == 200
print("OK: a very long dashed line is one line")

# 5) a set is one line in a layout, however many parts it has
base = {"project": {"name": "x"}, "plate": {"width_mm": 100, "height_mm": 100}, "ducts": [], "elements": [], "labels": []}
for count, status in ((10_001, 400), (1e300, 400), ("1e9", 400), (9, 200)):
    r = client.post("/export", json={"model": {**base, "groups": [{"id": "g", "lib_key": "no", "count": count, "x_mm": 0, "y_mm": 0, "internal_gap_mm": 0}]}, "library": {}}, headers=ME)
    assert r.status_code == status, (count, r.status_code, r.text)
assert dxf_build.how_many_parts({"elements": [1, 2], "groups": [{"count": 5}, {"count": -9}, {"count": "x"}, {}, None]}) == 7
print("OK: too many parts -> no")

# 6) the same for the lines of the DIN rails
for rails, status in (("M0 0 L1 1" * 20_001, 400), ("M0 0 L1 1", 200), ("M0 0 L1 1 <x>", 500)):
    r = client.post("/export", json={"model": base, "library": {}, "rails": rails}, headers=ME)
    assert r.status_code == status, (rails[:20], r.status_code, r.text[:200])
print("OK: too many lines -> no")
print("ALL GATE ASSERTIONS PASSED")
