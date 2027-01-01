"""The DXF of a panel in its cabinet: the drawing of the panel (dxf_build.py) and, left of it, the views of its cabinet.

Nothing is worked out here. The web says what is where (web/src/render/cabinetDxf.ts), for this file and for the PDF: so both
have the same scales, places and lines. Everything is in real mm; the tabs CABINET and PANEL look at it at their own scale.

Each view is a block, so that people can move it as a whole. The panel inside is a block in that block: a program that counts
blocks finds every part once, in the drawing of the panel.
"""
from __future__ import annotations

import math
import re
from contextlib import contextmanager
from typing import Any, Iterator

import ezdxf
from ezdxf.enums import TextEntityAlignment

from dxf_build import ARIAL_CAP_PER_EM, GREY, MONO, DxfAssembler

BLOCKS = {"front": "CABINET_FRONT", "door2": "CABINET_INNER", "inner": "CABINET_PLATE", "left": "CABINET_SIDE", "right": "CABINET_SIDE"}
BOTH_SIDES = {"left": "CABINET_LEFT", "right": "CABINET_RIGHT"}  # when a drawing has two of them
CABINET, NUTS = "CABINET", "NUTS"
# what is on the doors, and the fans and filters. web/src/service/dxfClient.ts looks for these names: a service from before leaves them out
DOOR, SIDE = "DOOR_PARTS", "SIDE_PARTS"
# How thick lines are on paper (1/100 mm), about as in the PDF: a side has thousands of them. For what has no other word.
THIN = {CABINET: 13, NUTS: 13, DOOR: 13, SIDE: 13, "PLATE": 18, "DUCT": 9, "EQUIP": 9, "TEXT": 13}
PAPER_W, PAPER_H = 420.0, 297.0


class InCabinet(DxfAssembler):
    def __init__(self, model: dict[str, Any], library: dict[str, Any], cabinet: dict[str, Any],
                 bom: list[dict[str, Any]] | None = None, marks: list[dict[str, Any]] | None = None):
        super().__init__(model, library, 1.0, bom, marks)
        self.cabinet = cabinet
        panel = cabinet["panel"]
        self.size, self.dash, self.note = float(panel["size"]), float(panel["dash"]), str(panel["note"])
        self.doc.layers.add(CABINET, color=MONO)
        self.doc.layers.add(NUTS, color=GREY)
        self.blocks = BLOCKS | (BOTH_SIDES if {"left", "right"} <= {view["view"] for view in cabinet["views"]} else {})
        for layer in sorted({self._layer(view) for view in cabinet["views"] if view.get("door")}):
            self.doc.layers.add(layer, color=MONO)
        for name, lineweight in THIN.items():
            if name in self.doc.layers:
                self.doc.layers.get(name).dxf.lineweight = lineweight

    @staticmethod
    def _layer(view: dict[str, Any]) -> str:
        """For the parts in this view."""
        return SIDE if view["view"] in BOTH_SIDES else DOOR

    def _mono(self, block: Any, done: set[str]) -> None:
        super()._mono(block, done)
        for e in block:
            e.dxf.lineweight = THIN["EQUIP"]

    @contextmanager
    def _in_block(self, name: str, height: float) -> Iterator[None]:
        """What is drawn now goes into this block. y counts from the top, `height` above its base point."""
        before = self.msp, self.plate_h
        self.msp, self.plate_h = self.doc.blocks.new(name), height
        yield
        self.msp, self.plate_h = before

    def _insert(self, name: str, x: float, y: float, height: float, layer: str) -> None:
        """The block with its top left corner at (x, y)."""
        self.msp.add_blockref(name, self._to_dxf(x, y + height), dxfattribs={"layer": layer})

    def _lines(self, lines: str, layer: str) -> None:
        """Lines as the web keeps them (dxf_cabinet.py writes them), as what they are in CAD: a line, a circle or a polyline."""
        if not re.fullmatch(r"[MLAZ\d\s.-]*", lines):
            raise ValueError("lines that nobody can read")
        attribs = {"layer": layer}
        for one in re.findall(r"M[^M]+", lines):
            words = re.findall(r"[MLAZ]|-?[\d.]+", one)
            points: list[list[float]] = []  # x, y, and how much the line bends from there (DXF: "bulge")
            radii: list[float] = []
            closed, i = False, 0
            while i < len(words):
                if words[i] == "Z":
                    closed, i = True, i + 1
                    continue
                bend = words[i] == "A"  # A radius radius 0 0 clockwise x y
                r, clockwise = (float(words[i + 1]), words[i + 5] == "1") if bend else (0.0, False)
                i += 6 if bend else 1
                x, y = self._to_dxf(float(words[i]), float(words[i + 1]))
                i += 2
                if points:
                    far = math.dist(points[-1][:2], (x, y))
                    if not far:
                        continue
                    points[-1][2] = math.tan(math.asin(min(1.0, far / (2 * r))) / 2) * (-1 if clockwise else 1) if r else 0.0
                    radii.append(r)
                points.append([x, y, 0.0])
            if closed and len(points) > 2 and points[0][:2] == points[-1][:2]:
                points.pop()
            r, middle = radii[0] if radii else 0.0, (sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))
            if closed and r and radii == [r] * 4 and all(abs(math.dist(p[:2], middle) - r) < 0.02 for p in points):
                self.msp.add_circle(middle, r, dxfattribs=attribs)  # four quarters: the web has no other circles
            elif len(points) == 2 and not points[0][2] and not closed:
                self.msp.add_line(points[0][:2], points[1][:2], dxfattribs=attribs)
            elif len(points) > 1:
                self.msp.add_lwpolyline(points, format="xyb", close=closed, dxfattribs=attribs)

    def _words(self, t: dict[str, Any]) -> None:
        self._text(str(t["text"]), float(t["x"]), float(t["y"]), float(t["em"]) * ARIAL_CAP_PER_EM, float(t.get("turn") or 0),
                   align=TextEntityAlignment.CENTER if t["anchor"] == "middle" else TextEntityAlignment.LEFT, bold=bool(t.get("bold")), thai=bool(t.get("thai")))

    def _panel_inside(self, panel: dict[str, Any]) -> None:
        """The panel in the cabinet: without tags and sizes, those are beside the large one."""
        height = float(self.model["plate"]["height_mm"])
        self.tags, self.covered = False, panel["covered"]
        with self._in_block("PANEL", height):
            self._panel()
            self._lines(panel["nuts"], NUTS)
            self._mistakes()
        self.tags, self.covered = True, []
        self._insert("PANEL", float(panel["x"]), float(panel["y"]), height, "0")

    def _view(self, view: dict[str, Any]) -> None:
        name, height = self.blocks[view["view"]], float(view["height"])
        with self._in_block(name, height):
            self._lines(view["lines"], CABINET)
            if view.get("panel"):
                self._panel_inside(view["panel"])
            for thing in view["front"]:  # a lamp, a switch: in front of the panel, so it hides what is behind it
                self._wipeout(*(float(thing["area"][k]) for k in ("x", "y", "w", "h")), CABINET)
                self._lines(thing["lines"], CABINET)
                if thing.get("name"):
                    self._words(thing["name"])
            for thing in view.get("door", []):
                if "text" in thing:
                    self._words(thing)
                else:
                    self._part_in_front(thing, self._layer(view))
        self._insert(name, float(view["x"]), float(view["y"]), height, CABINET)

    def _part_in_front(self, thing: dict[str, Any], layer: str) -> None:
        """A lamp, an operator panel, a name plate, a fan: its lines, or for a part of the library its block."""
        if thing.get("red"):
            self._place_mark(thing["red"])
            return
        x, y, w, h = (float(thing["area"][k]) for k in ("x", "y", "w", "h"))
        self._wipeout(x, y, w, h, layer)
        self._lines(thing["lines"], layer)
        if thing.get("lib_key"):
            self._place_element({"lib_key": thing["lib_key"], "x_mm": x, "y_mm": y})

    def _sheet(self, sheet: dict[str, Any]) -> None:
        """A tab: frame, title block, and a window through which people see a part of the drawing at 1:n."""
        tab, n, area = str(sheet["tab"]), float(sheet["n"]), {k: float(v) for k, v in sheet["area"].items()}
        layout = self._tab(tab)
        fy, *_ = self._sheet_chrome(layout, PAPER_W, PAPER_H, f"1:{n:g}", str(sheet["remark"]), str(sheet["sheet_no"]))
        layout.add_viewport(center=(float(sheet["x"]), fy(float(sheet["y"]))), size=(area["w"] / n, area["h"] / n),
                            view_center_point=self._to_dxf(area["x"] + area["w"] / 2, area["y"] + area["h"] / 2), view_height=area["h"])

    def build(self) -> ezdxf.document.Drawing:
        for view in self.cabinet["views"]:
            self._view(view)
        self._lines(self.cabinet["lines"], "TEXT")
        for t in self.cabinet["texts"]:
            self._words(t)
        self._panel()
        if nuts := self.cabinet["panel"]["nuts"]:
            with self._in_block("NUTS", self.plate_h):
                self._lines(nuts, NUTS)
            self._insert("NUTS", 0, 0, self.plate_h, NUTS)
        self._around()
        for sheet in self.cabinet["sheets"]:
            self._sheet(sheet)
        self._bom_sheets()
        self._show_all([sheet["area"] for sheet in self.cabinet["sheets"]])
        return self.doc


def assemble(model: dict[str, Any], library: dict[str, Any], cabinet: dict[str, Any],
             bom: list[dict[str, Any]] | None = None, marks: list[dict[str, Any]] | None = None):
    return InCabinet(model, library, cabinet, bom, marks).build()
