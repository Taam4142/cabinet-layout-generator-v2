/**
 * The drawing of a cabinet, to look at and to mark things in it. White lines go into the app, grey ones are left out.
 * Blue is the cabinet itself in each view, yellow the panel with its nuts. What a click or a box means is worked out in
 * model/cabinetMarks.ts. Without a tool one finger or the mouse moves the drawing; two fingers and the wheel always zoom.
 */
import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { VIEW_NAME } from "../model/cabinet";
import type { FoundView } from "../model/cabinetFinder";
import { around, mainPart } from "../model/cabinetLines";
import { lineAt, mark, panelView, toMark, type Scene, type Tool } from "../model/cabinetMarks";
import type { Box, Point } from "../model/geometry";
import { usePanZoom } from "../share/usePanZoom";
import type { View } from "../share/viewport";
import ZoomButtons from "../share/ZoomButtons";

interface Props {
  scene: Scene;
  tool: Tool | null;
  /** A click, or a box that was drawn, in units of the drawing. `reach`: so far beside a line is still on it. */
  onUse: (where: Point | Box, reach: number) => void;
}

const outline = ({ x, y, w, h }: Box) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const ring = ({ x, y, d }: Point & { d: number }) => `M${x - d / 2} ${y}a${d / 2} ${d / 2} 0 0 0 ${d} 0a${d / 2} ${d / 2} 0 0 0 ${-d} 0Z`;
const between = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

/** What a click here would do, drawn before it is done. null = nothing. */
function preview(tool: Tool, p: Point, scene: Scene, reach: number): string | null {
  if (tool === "lines") return lineAt(scene.lines, p, reach)?.d ?? null;
  if (tool !== "edges" && tool !== "panel" && tool !== "nuts") return null; // a view needs a box
  const next = mark(tool, p, scene, reach);
  if (typeof next === "string") return null;
  if (tool === "edges") return outline(next.bodies![next.bodies!.length - 1]);
  if (tool === "panel") return outline(next.panel!);
  const now = scene.found.panel!.nuts, after = next.nuts!;
  return [...after.filter((n) => !now.includes(n)), ...now.filter((n) => !after.includes(n))].map(ring).join("");
}

/** The names above the views, in px: always in sight, and none of them covers another one. */
function names(views: FoundView[], view: View, width: number): { name: string; left: number; top: number }[] {
  const out: { name: string; left: number; top: number; end: number }[] = [];
  for (const v of [...views].sort((a, b) => a.body.x - b.body.x)) {
    const name = VIEW_NAME[v.view], wide = 14 + 7 * name.length, x = view.x + v.body.x * view.scale;
    const left = x > 0 && x < width ? Math.min(x, width - wide) : x;
    let top = view.y + v.box.y * view.scale - 4;
    while (out.some((o) => o.end > left && Math.abs(o.top - top) < 20)) top -= 21;
    out.push({ name, left, top, end: left + wide });
  }
  return out;
}

export default function CabinetPicture({ scene, tool, onUse }: Props) {
  const { lines, found, marks } = scene;
  /* the part of the drawing in sight: the view with the panel, all views, or everything while a view is to be found */
  const whole = useMemo(() => mainPart(lines.map((l) => l.box)), [lines]);
  const now = useMemo(() => {
    if (tool === "panel" || tool === "nuts") return panelView({ marks, found })?.box ?? whole;
    const next = toMark({ marks, found }), one = tool && tool !== "edges" && tool !== "lines";
    return one || !found.views.length || (next && next !== "panel") ? whole : around(found.views.map((v) => v.box));
  }, [tool, marks, found, whole]);
  const [kept, setKept] = useState({ tool, part: now });
  if (kept.tool !== tool) setKept({ tool, part: now }); // while a tool is used, the drawing stands still
  const zoom = usePanZoom(tool ? kept.part : now, { pad: 30, foot: 34, closest: 60 });
  const { box, vp, view, at, fitAll } = zoom;
  useEffect(() => { if (tool && tool !== "edges" && tool !== "lines") fitAll(); }, [tool, fitAll]);

  const [own, rest] = useMemo(() => {
    const on = new Set(found.views.flatMap((v) => v.lines));
    return [true, false].map((is) => lines.filter((l) => on.has(l.d) === is).map((l) => l.d).join(""));
  }, [lines, found]);

  const [drag, setDrag] = useState<{ id: number; from: Point; to: Point } | null>(null); // a box on its way, in px
  const [over, setOver] = useState<Point | null>(null); // the mouse, in px
  const inDrawing = (p: Point): Point => ({ x: (p.x - view!.x) / view!.scale, y: (p.y - view!.y) / view!.scale });
  const reach = (e: PointerEvent) => (e.pointerType === "mouse" ? 8 : 18) / view!.scale;
  const hint = tool && over && view && !drag ? preview(tool, inDrawing(over), scene, 8 / view.scale) : null;

  function down(e: PointerEvent) {
    if (e.button === 2) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ }
    const p = at(e);
    setOver(null);
    if (tool && view && e.button === 0 && !drag && !zoom.dragging) { setDrag({ id: e.pointerId, from: p, to: p }); return; }
    if (drag) zoom.down(drag.id, drag.to); // a second finger: they pinch
    setDrag(null);
    zoom.down(e.pointerId, p);
  }
  function move(e: PointerEvent) {
    const p = at(e);
    if (drag?.id === e.pointerId) setDrag({ ...drag, to: p });
    else zoom.move(e.pointerId, p);
    if (tool && e.pointerType === "mouse" && !drag && !zoom.dragging) setOver(p);
  }
  function up(e: PointerEvent) {
    zoom.up(e.pointerId);
    if (drag?.id !== e.pointerId) return;
    setDrag(null);
    const to = at(e), far = Math.hypot(to.x - drag.from.x, to.y - drag.from.y) > (e.pointerType === "mouse" ? 5 : 12);
    onUse(far ? between(inDrawing(drag.from), inDrawing(to)) : inDrawing(to), reach(e));
  }

  return (
    <div ref={box} tabIndex={0} className={`cab-picture${tool ? " marking" : ""}${zoom.dragging ? " moving" : ""}`}
      aria-label="The drawing. Scroll or pinch to zoom, drag to move it; keys + − 0 and arrows."
      onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={(e) => { zoom.up(e.pointerId); setDrag(null); }} onPointerLeave={() => setOver(null)}
      onKeyDown={(e) => { if (e.key === "Escape" && drag) { e.preventDefault(); e.stopPropagation(); setDrag(null); } }}>
      {view && (
        <svg width="100%" height="100%" aria-hidden="true">
          <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
            <path className="rest" d={rest} />
            <path className="own" d={own} />
            {found.views.map((v) => <path key={v.view} className="body" d={outline(v.body)} />)}
            {found.panel && <path className="panel-line" d={outline(found.panel.box) + found.panel.nuts.map(ring).join("")} />}
            {hint && <path className="hint" d={hint} />}
          </g>
          {drag && <path className="drawn" d={outline(between(drag.from, drag.to))} />}
        </svg>
      )}
      {view && names(found.views, view, vp.w).map(({ name, ...place }) => <span key={name} className="cab-label" style={place}>{name}</span>)}
      <ZoomButtons {...zoom} />
    </div>
  );
}
