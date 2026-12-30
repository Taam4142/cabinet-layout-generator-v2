"""A cabinet drawing as plain facts: its lines, its texts and its dimensions (POST /cabinet).

Nothing is decided here and nothing is kept. The web looks for the views, the panel and its nuts in these facts
(web/src/model/cabinetFinder.ts), and a person checks what it found. All numbers are in the units of the drawing,
y down, from the top left corner of what is drawn.

A line is SVG path data with M, L, Z and A. A is always a part of a circle and never more than a quarter of it: so
circles stay exact, also when the numbers are rounded again. (Two halves would not: half a circle that is 0.01 mm too
wide has its middle in quite another place.) A cabinet is stored in the same form.
"""
from __future__ import annotations

import math
import re
from typing import Any, Iterable, Iterator

from ezdxf import path
from ezdxf.entities import DXFGraphic
from ezdxf.math import Vec3
from ezdxf.tools.text import plain_mtext

from dxf_upload import UNITS, NotReadable, read_dxf

# One cabinet is 1,000 to 25,000 things. Blocks inside blocks can make billions out of a small file.
MAX_THINGS = 100_000
CURVES = ("ELLIPSE", "SPLINE", "HELIX", "POLYLINE", "ARC", "CIRCLE", "LWPOLYLINE")
# Left out on purpose: fills, lines to a note, what isn't printed. Everything else that can't be read is counted.
SKIPPED = ("INSERT", "HATCH", "MPOLYGON", "SOLID", "TRACE", "LEADER", "MULTILEADER", "TOLERANCE", "ARC_DIMENSION", "LARGE_RADIAL_DIMENSION",
           "IMAGE", "WIPEOUT", "ACAD_TABLE", "POINT", "XLINE", "RAY", "VIEWPORT", "ATTDEF", "LIGHT")

Shape = list[tuple]  # (x, y) = a straight line to there; (x, y, radius, clockwise) = an arc


def _things(entities: Iterable, hidden: set[str]) -> Iterator:
    """What is printed, with the blocks taken apart; None = something that can't be read. A dimension stays whole: its
    lines are not the cabinet. A block comes too, only to be counted: else blocks inside blocks might never end."""
    for e in entities:
        if not isinstance(e, DXFGraphic):  # from another program, and without a picture of itself
            yield None
        elif e.dxf.layer.lower() in hidden or e.dxf.get("invisible", 0):
            continue
        elif e.dxftype() == "INSERT":
            yield from e.attribs
            for one in e.multi_insert() if e.mcount > 1 else (e,):
                yield one
                try:
                    yield from _things(one.virtual_entities(), hidden)
                except Exception:  # the block is missing, it is inside itself, or something in it is broken
                    yield None
        elif e.dxftype() in ("MLINE", "ACAD_PROXY_ENTITY"):
            try:
                parts = list(e.virtual_entities())
            except Exception:
                parts = []
            yield from parts or [None]
        else:
            yield e


def _bend(p: Vec3, q: Vec3, bulge: float) -> Shape:
    """From p to q as a polyline bends: `bulge` is the tangent of a quarter of the angle, below 0 = clockwise."""
    if abs(bulge) < 1e-6:
        return [(q.x, q.y)]
    if abs(bulge) > 0.4143:  # more than 90 degrees: two halves
        middle, half = p.lerp(q) + Vec3(q.y - p.y, p.x - q.x) * (bulge / 2), (math.sqrt(1 + bulge * bulge) - 1) / bulge
        return _bend(p, middle, half) + _bend(middle, q, half)
    return [(q.x, q.y, p.distance(q) * (1 + bulge * bulge) / (4 * abs(bulge)), bulge < 0)]


def _exact(e) -> Shape | None:
    """Straight lines and parts of circles as they are. None = something else, or a circle that is seen from the side."""
    kind = e.dxftype()
    if kind == "LINE":
        # always in the same direction, so that a line drawn twice is recognised
        return sorted([(e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y)])
    if kind not in ("ARC", "CIRCLE", "LWPOLYLINE") or abs(e.dxf.extrusion.z) < 0.9999:
        return None
    mirrored = e.dxf.extrusion.z < 0
    if kind == "LWPOLYLINE":
        points = [Vec3(p.x, p.y) for p in e.vertices_in_wcs()]
        if e.closed:
            points += points[:1]
        out: Shape = [(p.x, p.y) for p in points[:1]]
        for p, q, (bulge,) in zip(points, points[1:], e.get_points("b")):
            out += _bend(p, q, -bulge if mirrored else bulge)
        return out
    start = e.dxf.start_angle if kind == "ARC" else 0
    turn = ((e.dxf.end_angle - start) % 360 if kind == "ARC" else 0) or 360
    parts = math.ceil(turn / 90 - 1e-6)
    first, *rest = e.vertices(start + turn * i / parts for i in range(parts + 1))
    return [(first.x, first.y), *((p.x, p.y, e.dxf.radius, mirrored) for p in rest)]


def _fewer(points: Shape, off: float) -> Shape:
    """The same curve with fewer points: none of the points left out lies more than `off` beside it."""
    keep, todo = {0, len(points) - 1}, [(0, len(points) - 1)]
    while todo:
        i, j = todo.pop()
        (ax, ay), (bx, by) = points[i], points[j]
        long = math.hypot(bx - ax, by - ay)
        far, k = 0.0, i
        for m in range(i + 1, j):
            px, py = points[m][0] - ax, points[m][1] - ay
            beside = abs((bx - ax) * py - (by - ay) * px) / long if long else math.hypot(px, py)
            if beside > far:
                far, k = beside, m
        if far > off:
            keep.add(k)
            todo += [(i, k), (k, j)]
    return [points[k] for k in sorted(keep)]


def _text(e) -> tuple[str, float, float] | None:
    """A text and about where its middle is. Guessed from the number of letters: a server has none of the fonts."""
    if e.dxftype() == "MTEXT":
        words, high, at = e.plain_text(), e.dxf.char_height, e.dxf.insert
        row, column = divmod(e.dxf.attachment_point - 1, 3)  # 1 to 9: top left, top middle, …
    else:
        words, high = e.plain_text(), e.dxf.height
        across, up = e.dxf.halign, e.dxf.valign  # 0,0 = its first point; else the second point counts
        at = e.dxf.align_point if (across or up) and e.dxf.hasattr("align_point") else e.dxf.insert
        row, column = {0: 2, 1: 2, 2: 1, 3: 0}[up], {0: 0, 2: 2}.get(across, 1)
        if across == 4:
            row = 1
    rows = [r.strip() for r in words.splitlines() if r.strip()]
    if not rows:
        return None
    return " ".join(rows), at.x + (1 - column) * 0.35 * high * max(map(len, rows)), at.y + (row - 1) * 0.5 * high * len(rows)


def _dimension(e) -> dict[str, Any] | None:
    """A dimension straight across or straight up: the two points that it measures between, and the number it says.
    That number counts: the maker may have typed another one, or drawn the cabinet smaller than it is."""
    if e.dimtype > 1:  # an angle, a radius, a diameter
        return None
    a, b = e.dxf.defpoint2, e.dxf.defpoint3
    turn = (e.dxf.get("angle", 0) if e.dimtype == 0 else math.degrees(math.atan2(b.y - a.y, b.x - a.x))) % 180
    axis = "x" if min(turn, 180 - turn) < 0.1 else "y" if abs(turn - 90) < 0.1 else None
    drawn = abs(b.x - a.x) if axis == "x" else abs(b.y - a.y)
    if not axis or not drawn:
        return None
    typed = re.fullmatch(r"\s*(\d+(?:[.,]\d+)?)\s*(?:mm\.?)?\s*", plain_mtext(e.dxf.get("text", "")))
    factor = e.override().get("dimlfac", 1)
    says = float(typed[1].replace(",", ".")) if typed else drawn * (factor if factor > 0 else 1)
    return {"axis": axis, "x1": a.x, "y1": a.y, "x2": b.x, "y2": b.y, "says": says}


def _reach(at: list[float]) -> float:
    """How far a drawing goes. One in a hundred at each end doesn't count: a forgotten line can lie a kilometre away."""
    at, few = sorted(at), len(at) // 100
    return at[-1 - few] - at[few] if at else 0


def read_cabinet(data: bytes) -> dict[str, Any]:
    doc = read_dxf(data)
    hidden = {la.dxf.name.lower() for la in doc.layers if la.is_off() or la.is_frozen() or not la.dxf.get("plot", 1)}
    for e in doc.query("DIMENSION"):  # without this point ezdxf can't take the block apart that it is in
        if not e.dxf.hasattr("text_midpoint"):
            e.dxf.text_midpoint = e.dxf.defpoint
    shapes: list[Shape] = []
    curves, texts, dimensions, unread = [], [], [], 0
    for n, e in enumerate(_things(doc.modelspace(), hidden)):
        if n >= MAX_THINGS:
            raise NotReadable(f"This drawing has more than {MAX_THINGS:,} lines and texts. Save only the cabinet as DXF, then upload that file.")
        if e is None:
            unread += 1
            continue
        kind = e.dxftype()
        try:
            if kind == "DIMENSION":
                dimensions.append(_dimension(e))
            elif kind in ("TEXT", "MTEXT", "ATTRIB"):
                texts.append(_text(e))
            elif shape := _exact(e):
                shapes.append(shape)
            elif kind in CURVES:
                curves.append(e)
            elif kind not in SKIPPED:  # the body of a 3D model, …
                unread += 1
        except Exception:  # one broken thing must not cost the whole cabinet
            unread += 1

    size = max(_reach([p[i] for s in shapes for p in s]) for i in (0, 1)) or 1000
    fine = size / 40_000  # 0.12 mm on 5 metres: nobody sees that on paper
    for e in curves:  # everything else becomes short straight lines
        try:
            shapes.append(_fewer([(p.x, p.y) for p in path.make_path(e).flattening(fine)], fine))
        except Exception:
            unread += 1
    shapes = [s for s in shapes if len(s) > 1]
    if not shapes:
        raise NotReadable("There is nothing to see in this DXF. The cabinet must be in the model space, not in a layout tab.")

    left, top = min(p[0] for s in shapes for p in s), max(p[1] for s in shapes for p in s)
    digits = max(2, 5 - math.floor(math.log10(size)))  # 0.01 mm, or finer when the whole drawing is small

    def number(v: float) -> str:
        text = f"{v:.{digits}f}"
        return text.rstrip("0").rstrip(".") if "." in text else text

    def x(v: float) -> float:
        return round(v - left, digits) + 0.0  # + 0.0: never "-0"

    def y(v: float) -> float:
        return round(top - v, digits) + 0.0

    lines: dict[str, None] = {}  # keeps the order, and a line that is drawn twice only once
    for s in shapes:
        points = [(x(p[0]), y(p[1])) for p in s]
        if len(set(points)) == 1:
            continue
        closed = len(s) > 2 and points[0] == points[-1]
        d = ""
        for p, (px, py) in zip(s, points):
            arc = f"A{number(p[2])} {number(p[2])} 0 0 {p[3]:d} " if len(p) > 2 else "L" if d else "M"
            if closed and p is s[-1] and arc == "L":
                break  # the Z draws it
            d += f"{arc}{number(px)} {number(py)}"
        lines[d + "Z" * closed] = None

    return {
        "units": UNITS.get(int(doc.header.get("$INSUNITS", 0)), "other"),
        "lines": list(lines),
        "texts": [{"text": t[0], "x": x(t[1]), "y": y(t[2])} for t in texts if t],
        "dimensions": [{**d, "x1": x(d["x1"]), "y1": y(d["y1"]), "x2": x(d["x2"]), "y2": y(d["y2"]), "says": round(d["says"], 2)}
                       for d in dimensions if d],
        "unread": unread,  # how many things are missing in `lines`: people have to be told
    }
