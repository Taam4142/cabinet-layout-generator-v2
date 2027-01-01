"""Upload handling: equipment DXF -> measured bbox + clean SVG + retained block.

Mirrors the Step-0 spike. Returns what the upload-confirm modal needs:
the measured footprint (engineer confirms before it joins the library) and an
SVG for the editor view. The DXF is retained in the store for re-embedding on export.
Units: a drawing that isn't in mm by its own $INSUNITS is flagged, never converted
silently (many files are drawn in mm and say inches). The engineer chooses the size that
is right, and the file comes a second time with `to_mm`. (SKILL.md §3.1, CLAUDE.md §0)
"""
from __future__ import annotations

import itertools
import logging
import os
import tempfile
from typing import Any

import ezdxf
from ezdxf import bbox
from ezdxf.addons.drawing import RenderContext, Frontend, layout as dlayout
from ezdxf.addons.drawing import svg as ezsvg
from ezdxf.addons.drawing.config import BackgroundPolicy, Configuration, LinePolicy

import store

log = logging.getLogger("uvicorn.error")

# $INSUNITS as people say it
UNITS = {0: "not given", 1: "inches", 2: "feet", 4: "mm", 5: "cm", 6: "m"}


# The drawing of a part has up to 2,000 things. Blocks inside blocks can make millions out of a small file.
MAX_THINGS = 20_000
# A dashed line becomes its dashes: in a drawing of kilometres (a forgotten line, wrong units) these are millions, too.
DASHES_UP_TO_MM = 10_000


class NotReadable(ValueError):
    """This isn't a DXF that can be read. The text is for the person who uploads it."""


def read_dxf(data: bytes):
    if data[:4] == b"AC10":  # a DWG starts with its version: AC1015, AC1032, …
        raise NotReadable("This is a DWG file with the ending .dxf. Save it as DXF in your CAD program and upload that file.")
    # from a file: ezdxf.readfile finds the encoding ($DWGCODEPAGE / BOM) reliably, unlike decoding bytes ourselves
    fd, name = tempfile.mkstemp(suffix=".dxf")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        return ezdxf.readfile(name)
    except Exception as exc:
        log.warning("upload refused: %s", exc)  # for us only: it has a path of this computer in it
        raise NotReadable("This file can't be read as DXF. Save it again as DXF in your CAD program, then upload that file.") from exc
    finally:
        os.unlink(name)


def how_many(doc) -> int:
    """How many things are drawn, with all blocks taken apart. Each block is counted once, so this is quick for any file."""
    counted: dict[str, int] = {}

    def count(entities, inside: tuple[str, ...]) -> int:
        total = 0
        for e in entities:
            total += 1
            name = e.dxf.name if e.dxftype() == "INSERT" else None
            if name is None or name in inside or name not in doc.blocks:
                continue
            if name not in counted:
                counted[name] = count(doc.blocks[name], (*inside, name))
            total += counted[name] * max(1, e.mcount)
        return total

    try:
        return count(doc.modelspace(), ())
    except RecursionError:
        return MAX_THINGS + 1


def _in_mm(doc, to_mm: float) -> bytes:
    """The same drawing in real mm: all of it goes into a block, and that is inserted `to_mm` times as big about
    0,0 (the rail line stays on it). Scaling every thing by itself would lose the kinds ezdxf can't scale."""
    msp = doc.modelspace()
    name = next(n for n in (f"PART_{i}" for i in itertools.count(1)) if n not in doc.blocks)
    block = doc.blocks.new(name)
    for e in list(msp):
        msp.move_to_layout(e, block)
    msp.add_blockref(name, (0, 0), dxfattribs={"xscale": to_mm, "yscale": to_mm, "zscale": to_mm})
    doc.units = ezdxf.units.MM
    fd, path = tempfile.mkstemp(suffix=".dxf")
    os.close(fd)
    try:
        doc.saveas(path)
        with open(path, "rb") as f:
            return f.read()
    finally:
        os.unlink(path)


def process_upload(data: bytes, to_mm: float = 1.0) -> dict[str, Any]:
    """`to_mm`: how many mm one unit of the drawing is, chosen by the engineer (25.4 for inches)."""
    doc = read_dxf(data)
    if how_many(doc) > MAX_THINGS:
        raise NotReadable(f"This drawing has more than {MAX_THINGS:,} lines and texts. Save only the part as DXF, then upload that file.")
    if to_mm != 1:
        data = _in_mm(doc, to_mm)
    msp = doc.modelspace()

    insunits = int(doc.header.get("$INSUNITS", 0))
    ext = bbox.extents(msp, fast=False)
    if not ext.has_data:
        return {"ok": False, "error": "There is nothing to see in this DXF. The part must be in the model space, not in a layout tab."}

    width_mm = round(ext.size.x, 3)
    height_mm = round(ext.size.y, 3)
    if width_mm <= 0 or height_mm <= 0:  # e.g. a single line: nothing that can be placed
        return {"ok": False, "error": f"This drawing is {width_mm} × {height_mm} mm. A part needs a width and a height."}

    # DIN-rail datum from the DXF's own origin: engineers place 0,0 on the rail
    # line, so the distance from the part's TOP (extmax.y, +y is up) down to y=0 is
    # the rail offset the editor aligns by. Only trust it when the origin lands
    # inside the outline (± a margin) — a DXF drawn far from 0,0 falls back to centre.
    margin = max(5.0, 0.1 * height_mm)
    rail_from_origin = (ext.extmin.y - margin) <= 0 <= (ext.extmax.y + margin)
    rail_offset_mm = round(max(0.0, ext.extmax.y), 3) if rail_from_origin else None

    # render a clean SVG for the editor (native backend, no matplotlib). On white, like paper: there colour 7 is black and a
    # mask (WIPEOUT) is white. On the dark screen of CAD letters are white, and later nobody can tell them from a mask
    ctx = RenderContext(doc)
    backend = ezsvg.SVGBackend()
    dashes = LinePolicy.ACCURATE if max(width_mm, height_mm) <= DASHES_UP_TO_MM else LinePolicy.SOLID
    Frontend(ctx, backend, Configuration(background_policy=BackgroundPolicy.WHITE, line_policy=dashes, hatching_timeout=5)).draw_layout(msp)
    page = dlayout.Page(0, 0, dlayout.Units.mm, margins=dlayout.Margins.all(0))
    # a part of "1.4 × 3.5" (inches) would be all line: draw it big enough to be recognised
    big = 1.0 if insunits == 4 else max(1.0, 50 / max(width_mm, height_mm))
    svg_str = backend.get_string(page, settings=dlayout.Settings(scale=big))

    return {
        "ok": True,
        "block_ref": store.put(data),  # only now: a file that can't be used isn't kept
        "width_mm": width_mm,
        "height_mm": height_mm,
        # rail datum from the DXF origin (null → the editor defaults to the centre)
        "rail_offset_mm": rail_offset_mm,
        "rail_from_origin": rail_from_origin,
        "units": UNITS.get(insunits, f"unit no. {insunits}"),
        "units_confirmed": insunits == 4,  # if False, UI must ask the engineer
        "svg": svg_str,
        # the confirm-modal message (engineer confirms/denies before saving)
        "confirm_message": f"This part measured {width_mm} x {height_mm} mm. Correct?",
    }
