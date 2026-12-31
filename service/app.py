"""ezdxf service — FastAPI. It reads and writes DXF files and nothing else: a part comes in (/upload) and can be
fetched again (/block), a cabinet drawing is read (/cabinet), a layout goes out (/export).

Stateless w.r.t. layouts; touched ONLY on DXF up/download (SKILL.md §2). Phase 1
runs locally with no auth; Phase 2 will validate the Supabase token per request
and restrict CORS to the frontend domain (CLAUDE.md §5, SKILL.md §7 invariant 8).
"""
from __future__ import annotations

import io
import logging
import os
import re
import threading
from typing import Any

import ezdxf
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

import dxf_build
import dxf_cabinet
import dxf_in_cabinet
import dxf_upload
import store
from auth import require_user, access_list_answers, auth_enabled, require_auth_configured

log = logging.getLogger("uvicorn.error")

# The `detail` of a refusal is shown to people as it is: say what happened and what to do, never a path or an
# exception text. What only we need goes to the log.
STORE_AWAY = "The store for the part drawings doesn't answer. Try again in a minute."

app = FastAPI(title="Cabinet Layout — ezdxf service", version="0.1.0")

# Allowed origins come from ALLOWED_ORIGINS (comma-separated) so the deployed
# frontend domain can be added without a code change; defaults to local dev.
_origins = os.environ.get(
    "ALLOWED_ORIGINS",
    "http://localhost:5180,http://127.0.0.1:5180",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, Any]:
    # `storage`/`auth` are booleans only (no secrets) so the deployed config can be
    # confirmed at a glance: storage=false means uploaded blocks WON'T survive a
    # restart (Supabase Storage env not set) — the usual cause of a missing-block export.
    return {
        "status": "ok",
        "ezdxf": ezdxf.__version__,
        "storage": store.storage_enabled(),
        "auth": auth_enabled(),
        # require_auth=true + auth=false means the service is FAILING CLOSED (503s)
        # because REQUIRE_AUTH is set but the secret is missing — a config alarm.
        "require_auth": require_auth_configured(),
        # false = the database didn't say who is on the access list: every signed-in person gets in (auth.py).
        # null = nobody has used the service since it started.
        "access_list": access_list_answers(),
        # which build is live (Render sets this; the repo is public, so it's no secret):
        # a deploy can be confirmed instead of assumed. Empty when run locally.
        "commit": os.environ.get("RENDER_GIT_COMMIT", "")[:7],
    }


# Equipment DXFs are well under 1 MB; cap the read so a huge/wrong file can't OOM
# the free-tier instance for everyone (RISK_REVIEW R4). Read in chunks and bail
# past the cap rather than loading the whole body into memory.
MAX_UPLOAD_BYTES = 20 * 1024 * 1024


@app.post("/upload")
async def upload(file: UploadFile = File(...), to_mm: float = Form(1.0, gt=0, le=1000), _user: str | None = Depends(require_user)) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".dxf"):
        raise HTTPException(400, "This is not a .dxf file.")
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(1024 * 256)
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "This file is bigger than 20 MB. The drawing of one part is usually under 1 MB: save only the part as DXF.")
        chunks.append(chunk)
    data = b"".join(chunks)
    try:
        result = dxf_upload.process_upload(data, to_mm)
    except dxf_upload.NotReadable as exc:
        raise HTTPException(422, str(exc)) from exc
    except store.StoreUnavailable as exc:
        log.warning("upload: store %s", exc)
        raise HTTPException(503, STORE_AWAY) from exc
    except Exception as exc:
        log.exception("upload")
        raise HTTPException(500, f"This drawing couldn't be measured ({type(exc).__name__}).") from exc
    if not result["ok"]:
        raise HTTPException(422, result["error"])
    return result


# Reading a drawing takes about 12 times its size in memory: two big ones at once are too much for the free server.
_one_at_a_time = threading.Lock()


@app.post("/cabinet")
def cabinet(file: UploadFile = File(...), _user: str | None = Depends(require_user)) -> dict[str, Any]:
    """The lines, texts and dimensions of a cabinet drawing. Nothing is kept: the web finds the views and the panel, a
    person checks them, and only then the cabinet goes into the list. No `async`, so that a long drawing stops nobody."""
    if not (file.filename or "").lower().endswith(".dxf"):
        raise HTTPException(400, "This is not a .dxf file.")
    if (file.size or 0) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "This file is bigger than 20 MB. The drawing of one cabinet is usually under 7 MB: save only the cabinet as DXF.")
    try:
        with _one_at_a_time:  # until then it waits on the disk
            return dxf_cabinet.read_cabinet(file.file.read())
    except dxf_upload.NotReadable as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        log.exception("cabinet")
        raise HTTPException(500, f"This drawing couldn't be read ({type(exc).__name__}).") from exc


# block ids are store-generated slugs; reject anything else so the id can never
# traverse paths or smuggle URL syntax into the storage lookup
_BLOCK_ID = re.compile(r"^[A-Za-z0-9_-]{1,80}$")


@app.get("/block/{block_id}")
def get_block(block_id: str, _user: str | None = Depends(require_user)) -> FileResponse:
    """Download a retained equipment DXF by its block ref — used by the portable
    bundle export (layout JSON + the DXFs it references), CLAUDE.md §5 anti-lock-in."""
    if not _BLOCK_ID.match(block_id):
        raise HTTPException(400, "Invalid block id.")
    try:
        p = store.path(block_id)
    except store.BlockNotFoundError:
        raise HTTPException(404, "The drawing of this part is not on the server any more. Upload its DXF again.") from None
    except store.StoreUnavailable as exc:
        log.warning("block: store %s", exc)
        raise HTTPException(503, STORE_AWAY) from exc
    return FileResponse(p, media_type="application/dxf",
                        filename=f"{block_id}.dxf")


class ExportRequest(BaseModel):
    model: dict[str, Any]
    library: dict[str, Any]
    scale: float = 1.0  # 1.0 = 1:1, 0.01 = 1:100
    # BOM rows (already aggregated + collapsed by the TS core, buildBom) for the DXF
    # BOM layout tab; optional so older clients still export the layout-only DXF.
    bom: list[dict[str, Any]] | None = None
    # red boxes for what can't be drawn, laid out by the web (model/marks.ts); optional too
    marks: list[dict[str, Any]] | None = None
    # the panel in its cabinet: what is drawn where, worked out by the web (render/cabinetDxf.ts). Always in real size.
    cabinet: dict[str, Any] | None = None


def _safe_filename(name: str) -> str:
    """ASCII-safe filename for the Content-Disposition header (latin-1 only)."""
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("_")
    return base or "layout"


@app.post("/export")
def export(req: ExportRequest, _user: str | None = Depends(require_user)) -> Response:
    if req.scale not in (1.0, 0.01):
        raise HTTPException(400, "scale must be 1.0 (1:1) or 0.01 (1:100).")
    if req.cabinet and req.scale != 1.0:
        raise HTTPException(400, "A drawing with the cabinet is always in real size (1:1).")
    try:
        doc = (dxf_in_cabinet.assemble(req.model, req.library, req.cabinet, req.bom, req.marks) if req.cabinet
               else dxf_build.assemble(req.model, req.library, req.scale, req.bom, req.marks))
        buf = io.StringIO()
        doc.write(buf)
        data = buf.getvalue().encode("utf-8")
    except store.InvalidBlockId as exc:
        # a client-supplied block_ref that isn't a store slug (path traversal attempt
        # or corrupt library) — reject cleanly, never let it reach the filesystem.
        raise HTTPException(400, f"Invalid block reference in the layout ({exc}).") from exc
    except store.BlockNotFoundError as exc:
        # uploaded before Storage backing was live, then the cache was wiped. The web puts the name of
        # the part here instead of "a part (block …)": this service doesn't know which one people see
        raise HTTPException(
            422,
            f"The drawing of a part (block {exc}) is not on the server any more. "
            "Upload its DXF again and use the new part in its place, then export again.",
        ) from exc
    except store.StoreUnavailable as exc:
        log.warning("export: store %s", exc)
        raise HTTPException(503, STORE_AWAY) from exc
    except Exception as exc:  # return a clean error (CORS-headed), never a raw crash
        log.exception("export")
        raise HTTPException(500, f"The DXF couldn't be put together ({type(exc).__name__}: {exc}).") from exc
    name = _safe_filename(str(req.model.get("project", {}).get("name", "layout")))
    return Response(
        content=data,
        media_type="application/dxf",
        headers={"Content-Disposition": f'attachment; filename="{name}.dxf"'},
    )
