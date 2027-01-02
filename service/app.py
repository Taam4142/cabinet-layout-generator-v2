"""ezdxf service — FastAPI. It reads and writes DXF files and nothing else: a part comes in (/upload) and can be
fetched again (/block), a cabinet drawing is read (/cabinet), a layout goes out (/export).

Stateless w.r.t. layouts; touched ONLY on DXF up/download (SKILL.md §2). Who may use it and how much may come is
asked in front of all endpoints, before a body is read (gate.py); on a computer without the SUPABASE_… variables it is open.
"""
from __future__ import annotations

import io
import logging
import os
import re
import threading
from typing import Any

import ezdxf
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

import dxf_build
import dxf_cabinet
import dxf_in_cabinet
import dxf_upload
import store
from auth import access_list_answers, auth_enabled, require_auth_configured
from gate import MB, Gate

log = logging.getLogger("uvicorn.error")

# The `detail` of a refusal is shown to people as it is: say what happened and what to do, never a path or an
# exception text. What only we need goes to the log.
STORE_AWAY = "The store for the part drawings doesn't answer. Try again in a minute."

app = FastAPI(title="Cabinet Layout — ezdxf service", version="0.1.0", docs_url=None, redoc_url=None, openapi_url=None)

# Allowed origins come from ALLOWED_ORIGINS (comma-separated) so the deployed
# frontend domain can be added without a code change; defaults to local dev.
_origins = os.environ.get(
    "ALLOWED_ORIGINS",
    "http://localhost:5180,http://127.0.0.1:5180",
)
# Drawings of parts are well under 1 MB, those of cabinets under 7. A bigger file could fill the memory of the free server for everyone (RISK_REVIEW R4).
MAX_UPLOAD_BYTES = 20 * MB
TOO_BIG = "This file is bigger than 20 MB. The drawing of one part is usually under 1 MB, that of a cabinet under 7 MB: save only that as DXF."
# A layout with 500 parts and its cabinet is under 1 MB, and JSON takes ten times its size in memory.
MAX_EXPORT_BYTES = 10 * MB
# the last one added is the outermost: a "no" of the gate must have the CORS headers too, or the browser doesn't show it
app.add_middleware(Gate, limits={
    "/upload": (MAX_UPLOAD_BYTES + MB, TOO_BIG),  # + what a form puts around the file
    "/cabinet": (MAX_UPLOAD_BYTES + MB, TOO_BIG),
    "/export": (MAX_EXPORT_BYTES, "This layout is too big for one DXF."),
})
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
        # false = the database didn't say who is on the access list: only who was on it in the last day gets in (auth.py).
        # null = nobody has used the service since it started.
        "access_list": access_list_answers(),
        # which build is live (Render sets this; the repo is public, so it's no secret):
        # a deploy can be confirmed instead of assumed. Empty when run locally.
        "commit": os.environ.get("RENDER_GIT_COMMIT", "")[:7],
    }


# Reading a drawing takes about 12 times its size in memory: two big ones at once are too much for the free server.
_one_at_a_time = threading.Lock()


def _drawing(file: UploadFile) -> bytes:
    if not (file.filename or "").lower().endswith(".dxf"):
        raise HTTPException(400, "This is not a .dxf file.")
    if (file.size or 0) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, TOO_BIG)
    return file.file.read()


# Both are `def`, not `async def`: then they work beside the others, and nobody waits for the answer of somebody else.
@app.post("/upload")
def upload(file: UploadFile = File(...), to_mm: float = Form(1.0, gt=0, le=1000)) -> dict[str, Any]:
    try:
        with _one_at_a_time:  # until then it waits on the disk
            result = dxf_upload.process_upload(_drawing(file), to_mm)
    except dxf_upload.NotReadable as exc:
        raise HTTPException(422, str(exc)) from exc
    except store.StoreUnavailable as exc:
        log.warning("upload: store %s", exc)
        raise HTTPException(503, STORE_AWAY) from exc
    except HTTPException:
        raise
    except Exception as exc:
        log.exception("upload")
        raise HTTPException(500, f"This drawing couldn't be measured ({type(exc).__name__}).") from exc
    if not result["ok"]:
        raise HTTPException(422, result["error"])
    return result


@app.post("/cabinet")
def cabinet(file: UploadFile = File(...)) -> dict[str, Any]:
    """The lines, texts and dimensions of a cabinet drawing. Nothing is kept: the web finds the views and the panel, a
    person checks them, and only then the cabinet goes into the list."""
    try:
        with _one_at_a_time:
            return dxf_cabinet.read_cabinet(_drawing(file))
    except dxf_upload.NotReadable as exc:
        raise HTTPException(422, str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        log.exception("cabinet")
        raise HTTPException(500, f"This drawing couldn't be read ({type(exc).__name__}).") from exc


@app.get("/block/{block_id}")
def get_block(block_id: str) -> FileResponse:
    """Download a retained equipment DXF by its block ref — used by the portable
    bundle export (layout JSON + the DXFs it references), CLAUDE.md §5 anti-lock-in."""
    try:
        p = store.path(block_id)
    except store.InvalidBlockId:
        raise HTTPException(400, "Invalid block id.") from None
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
    # what people see of the DIN rails, as lines (model/rails.ts): here nothing hides what is behind a part
    rails: str | None = None
    # the parts whose tag stands at their left: on an upright rail the next part is above them
    beside: list[str] | None = None
    # the panel in its cabinet: what is drawn where, worked out by the web (render/cabinetDxf.ts). Always in real size.
    cabinet: dict[str, Any] | None = None


def _safe_filename(name: str) -> str:
    """ASCII-safe filename for the Content-Disposition header (latin-1 only)."""
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("_")
    return base or "layout"


@app.post("/export")
def export(req: ExportRequest) -> Response:
    if req.scale not in (1.0, 0.01):
        raise HTTPException(400, "scale must be 1.0 (1:1) or 0.01 (1:100).")
    if req.cabinet and req.scale != 1.0:
        raise HTTPException(400, "A drawing with the cabinet is always in real size (1:1).")
    if dxf_build.how_many_parts(req.model) > dxf_build.MAX_PARTS:
        raise HTTPException(400, f"This layout has more than {dxf_build.MAX_PARTS:,} parts. Is the number of parts in a set right?")
    if (req.rails or "").count("M") > dxf_build.MAX_RAIL_LINES:
        raise HTTPException(400, "The DIN rails of this layout have too many lines. Are their lengths right?")
    try:
        more = (req.bom, req.marks, req.rails, req.beside)
        doc = (dxf_in_cabinet.assemble(req.model, req.library, req.cabinet, *more) if req.cabinet
               else dxf_build.assemble(req.model, req.library, req.scale, *more))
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
        raise HTTPException(500, f"The DXF couldn't be put together ({type(exc).__name__}).") from exc
    name = _safe_filename(str(req.model.get("project", {}).get("name", "layout")))
    return Response(
        content=data,
        media_type="application/dxf",
        headers={"Content-Disposition": f'attachment; filename="{name}.dxf"'},
    )
