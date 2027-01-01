/**
 * The drawing area of the tab "Cabinet": the cabinet from the front, its second door, the inside with the panel, and both sides.
 * The panel is changed in its own tab, here it is one picture. The lines are path data that readPictures has checked, so
 * nothing out of a file can run here. Wheel, mouse and fingers move and zoom it as on a shared page (share/usePanZoom). The
 * mouse can also move the handle and the master key lock, the parts on the doors, and fans and filters (useDoors.ts).
 */
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent, type ReactNode, type Ref } from "react";
import NoAnswer from "../lib/NoAnswer";
import { VIEW_NAME } from "../model/cabinet";
import { withOptions, type Movable } from "../model/cabinetOptions";
import { inCabinet, nutsBehind, type InCabinet } from "../model/cabinetPanel";
import { scaleOnA3 } from "../model/cabinetSheet";
import { insideOf, type Inside } from "../model/cabinetDepth";
import { isSide, type SideAreas } from "../model/cabinetSides";
import { depthOf } from "../model/depth";
import type { Box, Point, Size } from "../model/geometry";
import { SPEC_LINES } from "../model/specLines";
import type { CabinetPictures, Cover, LayoutCabinet, LayoutModel, Library } from "../model/types";
import { arrange, boldAt, dragTo, panelPicture, screenViews, signs, specOnScreen, type Show } from "../render/cabinetScreen";
import { depthPicture, nearOnPlate } from "../render/depthDrawing";
import { overPanel } from "../render/doorDrawing";
import { usePanZoom } from "../share/usePanZoom";
import { usePictures } from "../store/usePictures";
import DoorLayer, { DepthBoxes, DepthLayer, DoorGrips } from "./DoorLayer";
import SpecLayer from "./SpecLayer";
import { useDoors, type DoorEditing } from "./useDoors";
import { usePanel } from "./usePanel";
import { READABLE_PX } from "./zoom";

/** For the zoom buttons in the top bar. */
export interface StageZoom { zoomBy: (factor: number) => void; fitAll: () => void }

interface Common {
  library: Library;
  show: Show;
  /** px per mm, whenever it changes. */
  onZoom: (pxPerMm: number) => void;
  /** Somebody moved it there. null = only for admins. */
  onMove: ((what: Movable, y_mm: number) => void) | null;
  /** The parts on the doors, and the fans and filters. null = only for admins. */
  door: DoorEditing | null;
  /** Where the doors and the plate are in the drawing of the cabinet: then the side views show how deep things are. null = they don't. */
  inside: Inside | null;
  ref: Ref<StageZoom>;
}

interface Props extends Common {
  model: LayoutModel;
  /** Where there is room on the sides of the cabinet. null = its drawing is still on its way. */
  areas: SideAreas | null;
  /** false = the other tab is in front. Then nothing is worked out, and the view stays as it is. */
  active: boolean;
  /** Choose a cabinet. null = only for admins. */
  onChoose: (() => void) | null;
}

export default function CabinetStage({ model, library, areas, active, onChoose, ...rest }: Props) {
  const [now, setNow] = useState({ model, library });
  if (active && (now.model !== model || now.library !== library)) setNow({ model, library });
  const [pictures, load] = usePictures(now.model.cabinet?.drawing.id);

  return (
    <div className="cabinet-stage" hidden={!active}>
      {!inCabinet(now.model) ? (
        <div className="stage-says">
          <h2>No cabinet yet</h2>
          <p>Choose one to see this panel inside its cabinet: front, inside and side.</p>
          {onChoose && <button type="button" onClick={onChoose}>Choose a cabinet…</button>}
        </div>
      ) : pictures && areas ? (
        <Drawing key={now.model.cabinet.drawing.id} {...rest} model={now.model} library={now.library} pictures={pictures} areas={areas} />
      ) : (
        <div className="stage-says">
          {pictures === undefined ? <p>Loading the drawing of the cabinet…</p> : <NoAnswer onRetry={load}>The drawing of the cabinet didn't load.</NoAnswer>}
        </div>
      )}
    </div>
  );
}

/** The cabinet without its door parts and its spec lines, and without the heights of its fans and filters. It is the same one until
 *  something about the cabinet itself changes, or which sides are on the sheet: its lines are many. */
function useBare({ drawing, parts: _, lines: __, fans, filters, ...chosen }: LayoutCabinet): LayoutCabinet {
  const flat = (covers?: Cover[]) => covers?.map((o) => ({ ...o, y_mm: 0 }));
  const options = JSON.stringify({ ...chosen, fans: flat(fans), filters: flat(filters) });
  return useMemo(() => ({ drawing, ...JSON.parse(options) as object }), [drawing, options]);
}

/** What is near the mouse while it moves something: where that is now. `x`, `y` in px. */
const Tip = ({ x, y, children }: Point & { children: ReactNode }) => <div className="tip" style={{ left: x + 10, top: y, transform: "translateY(-50%)" }}>{children}</div>;

function Drawing({ model, library, pictures, areas, show, onZoom, onMove, door, inside: found, ref }: Common & { model: InCabinet; pictures: CabinetPictures; areas: SideAreas }) {
  const { plate, cabinet: { lines: specLines } } = model, cabinet = useBare(model.cabinet), canEdit = !!door;
  const chosen = useMemo(() => withOptions({ cabinet, plate }, pictures), [cabinet, plate, pictures]);
  const n = scaleOnA3({ cabinet: { ...chosen.model.cabinet, lines: specLines }, plate }); // they can need room on the sheet
  const views = useMemo(() => screenViews(chosen, show, n), [chosen, show, n]);
  const nuts = useMemo(() => nutsBehind({ cabinet, plate }), [cabinet, plate]);
  const zoom = usePanZoom(useCallback((room: Size) => arrange(views, room, show === "all" ? specOnScreen({ lines: specLines }, room.w, canEdit) : null), [views, show, specLines, canEdit]),
    { arrows: !door?.selected.length });
  const { box, content, view, at, fitAll, zoomBy } = zoom, now = view?.scale ?? 0;

  const shown = useRef(show); // another view: all of it in sight, wherever somebody had moved the one before
  useEffect(() => { if (shown.current !== show) fitAll(); shown.current = show; }, [show, fitAll]);
  useEffect(() => { if (now) onZoom(now); }, [now, onZoom]);
  useImperativeHandle(ref, () => ({ zoomBy, fitAll }));

  const doors = useDoors({
    model, library, views, pictures, areas, places: content.places, edit: view && door, pxPerMm: now || 1,
    at: (e) => { const px = at(e); return { px, mm: { x: (px.x - (view?.x ?? 0)) / now, y: (px.y - (view?.y ?? 0)) / now } }; },
  }), { held } = doors;

  const inside = views.find((v) => v.panel)?.panel, bold = boldAt(now || 1), layout = usePanel(model);
  const covered = JSON.stringify(inside ? [...inside.covered, ...overPanel(doors.pieces, inside)] : []);
  const panel = useMemo(() => inside && panelPicture(layout, library, JSON.parse(covered) as Box[], bold), [layout, library, inside, covered, bold]);
  const { lines, texts } = useMemo(() => signs(views, content, now), [views, content, now]);

  const depth = useMemo(() => {
    if (!found) return null;
    const m = { ...model, cabinet: doors.now }, inside = insideOf(doors.now, found), check = depthOf(m, library, inside, areas);
    return { rooms: check.rooms, near: nearOnPlate(check), of: { left: depthPicture(check, inside, m, "left"), right: depthPicture(check, inside, m, "right") } };
  }, [model, doors.now, library, areas, found]);

  function down(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ }
    if (!doors.down(e)) zoom.down(e.pointerId, at(e));
  }

  /** A thing on the front on its way. `held` = so far below its middle the mouse has it. */
  const [drag, setDrag] = useState<{ thing: Movable; held: number; y: number } | null>(null);
  const front = views.findIndex((v) => v.view === "front");
  const height = (e: PointerEvent) => (at(e).y - view!.y) / now - content.places[front].y; // mm from the top of the cabinet
  function take(e: PointerEvent, thing: Movable) {
    if (!onMove || e.pointerType === "touch" || e.button !== 0) return;
    e.stopPropagation(); // the drawing stays where it is
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ thing, held: height(e) - thing.y, y: thing.y });
  }
  const pull = (e: PointerEvent) => { if (drag) setDrag({ ...drag, y: dragTo(drag.thing, height(e) - drag.held, now) }); };
  function drop() {
    if (drag && drag.y !== drag.thing.y) onMove?.(drag.thing, drag.y);
    setDrag(null);
  }
  /** Where a place in a view is in the window. */
  const inWindow = (i: number, x: number, y: number): Point => ({ x: view!.x + (content.places[i].x + x) * now, y: view!.y + (content.places[i].y + y) * now });
  const heldIn = held ? views.findIndex((v) => v.view === held.on) : -1;

  return (
    <div ref={box} tabIndex={0} className={`cabinet-drawing${zoom.dragging ? " moving" : ""}`}
      aria-label="The cabinet. Scroll or pinch to zoom, drag to move it; keys + − 0 and arrows."
      onPointerDown={down} onPointerMove={(e) => { if (!doors.move(e)) zoom.move(e.pointerId, at(e)); }}
      onPointerUp={(e) => { doors.up(e); zoom.up(e.pointerId); }} onPointerCancel={(e) => { doors.cancel(); zoom.up(e.pointerId); }}
      onDragOver={doors.onDragOver} onDrop={doors.onDrop}
      onKeyDown={(e) => { if (e.key === "Escape") { setDrag(null); doors.cancel(); } }}>
      {view && (
        <svg width="100%" height="100%" role="img" aria-label={`${cabinet.drawing.model}: ${views.map((v) => VIEW_NAME[v.view]).join(", ")}`}>
          <g transform={`translate(${view.x} ${view.y}) scale(${now})`}>
            {views.map((v, i) => (
              <g key={v.view} className={`${v.view}${v.pale ? " pale" : ""}`} transform={`translate(${content.places[i].x} ${content.places[i].y})`}>
                <g className="drawing">
                  <path className="ground" d={v.ground} />
                  <path className="line" d={v.lines} />
                </g>
                {v.panel && panel && (
                  <g transform={`translate(${v.panel.x} ${v.panel.y})`}>
                    <image href={panel.url} x={panel.x} y={panel.y} width={panel.w} height={panel.h} />
                    {nuts.map((n, k) => <circle key={k} className="nut" cx={n.x_mm} cy={n.y_mm} r={n.d_mm / 2} />)}
                  </g>
                )}
                {v.front.map(({ area: a, lines: d, name: t }, k) => (
                  <g key={k}>
                    <rect className="ground" x={a.x} y={a.y} width={a.w} height={a.h} />
                    <path className="line" d={d} />
                    {t && t.em * now >= READABLE_PX && <text x={t.x} y={t.y} fontSize={t.em} textAnchor="middle">{t.text}</text>}
                  </g>
                ))}
                {doors.pieces[v.view] && <DoorLayer pieces={doors.pieces[v.view]!} library={library} pxPerMm={now} />}
                {depth && isSide(v.view) && <DepthLayer picture={depth.of[v.view]} pxPerMm={now} />}
                {depth && v.panel && <DepthBoxes boxes={depth.near} />}
                {onMove && v.movable.map((thing) => (
                  <rect key={thing.what} className="grip" x={thing.area.x} y={thing.area.y} width={thing.area.w} height={thing.area.h}
                    onPointerDown={(e) => take(e, thing)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>
                    <title>Drag it up or down</title>
                  </rect>
                ))}
                {drag && v.view === "front" && <path className="going" d={drag.thing.lines} transform={`translate(0 ${drag.y - drag.thing.y})`} />}
                {door && <DoorGrips doors={doors} view={v} pxPerMm={now} selected={door.selected} rooms={depth?.rooms ?? null} />}
              </g>
            ))}
          </g>
          <g transform={`translate(${view.x} ${view.y})`}>
            <path className="size" d={lines} />
            {texts.map((t, i) => (
              <text key={i} className={t.pale ? "off" : undefined} x={t.x} y={t.y} fontSize={t.em} fontWeight={t.bold ? 700 : undefined} textAnchor="middle"
                transform={t.turn ? `rotate(${t.turn} ${t.x} ${t.y})` : undefined}>{t.text}</text>
            ))}
            {content.spec && <SpecLayer spec={content.spec} pxPerMm={now} scale={content.scale} canEdit={canEdit} selected={door?.selected[0] === SPEC_LINES} />}
          </g>
        </svg>
      )}
      {view && drag && front >= 0 && (
        <Tip {...inWindow(front, drag.thing.area.x + drag.thing.area.w, drag.y)}>
          {+drag.y.toFixed(1)} mm from the top{drag.y === drag.thing.usual && (drag.thing.what === "handle" ? ": half height" : ": its usual place")}
        </Tip>
      )}
      {view && held && heldIn >= 0 && (
        <Tip {...inWindow(heldIn, held.box.x + held.box.w, held.box.y + held.box.h / 2)}>{held.says}</Tip>
      )}
    </div>
  );
}
