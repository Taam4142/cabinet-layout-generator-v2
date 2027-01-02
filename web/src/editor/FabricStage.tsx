/**
 * Fabric.js canvas — the VIEW only. Renders the JSON model and reports user
 * edits (move) back via onMove; it never owns truth. (CLAUDE.md §5.)
 *
 * Zoom/pan use Fabric's viewport transform: the canvas fills the workspace and we
 * zoom/pan within it (no DOM scrolling). Object coordinates stay in millimetres
 * regardless of zoom/pan, so move/snap math is unaffected. Equipment can be moved
 * but NOT resized (handles disabled); rotation is via the properties panel. (brief §7)
 *
 *  - mouse wheel       → zoom at the cursor
 *  - drag empty space  → pan
 *  - fingers: a tap selects, a drag pans (or moves what is selected already), two fingers zoom
 *  - zoom buttons/Fit  → driven by the `zoom` / `fitNonce` props from App
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, Circle, Rect, Textbox, FabricText, Line, Path, type FabricObject } from "fabric";
import { ductLength, ductText } from "../model/places";
import type { LayoutModel, Library } from "../model/types";
import { drawable, ductDrawable, libItemSize } from "../model/resolve";
import { rotatedFootprint } from "../model/geometry";
import { anchorHost, ductDimsFromBox, moveEntity, type EntityKind } from "../model/edit";
import { stepTag } from "../model/tags";
import { groupLayout } from "../model/sets";
import { hintFor, type Hint } from "../model/hint";
import { marks } from "../model/marks";
import { marqueeSelect } from "../model/marquee";
import { computeSnap } from "../model/align";
import { snapDuct } from "../model/ductsnap";
import { railHasParts, railLength, railLines, snapToRail, tagsBeside } from "../model/rails";
import { isUpright, railBox, railsIn } from "../model/railShape";
import { rowDims, detectRows, DIM_TEXT_MM } from "../model/rows";
import { plateDims } from "../model/plateDims";
import {
  contentHeight, contentLeft, contentWidth, fitFontSize, noteFontMm, tagFontMm, unconfirmedNote,
  besideTagMm, LABEL_FONT_MM, MARK_STYLE, NOTE_AT_MM, TAG_GAP_MM, UNCONFIRMED_DASH_MM, VERTICAL_TEXT_DEG,
} from "../render/toSvg";
import { sizeUnconfirmed, unconfirmedKeys } from "../model/confirm";
import { nutsBehind } from "../model/cabinetPanel";
import { pinchStep } from "../share/viewport";
import { onTwoFingers } from "./fingers";
import { PartBox, PartPictures } from "./partPicture";
import { MAX_ZOOM, MIN_ZOOM, READABLE_PX, clampZoom } from "./zoom";

export interface Selection {
  id: string;
  kind: EntityKind;
}

interface Props {
  model: LayoutModel;
  library: Library;
  zoom: number; // px per mm
  /** When on, dragging a part near another snaps it adjacent + rail-aligned. */
  alignEnabled: boolean;
  /** Currently-selected entity ids (one => editable; many => multi-select). */
  selectedIds: string[];
  /** Bump this number to trigger a fit-to-view. */
  fitNonce: number;
  /** Ids of entities that overlap something — drawn with a red alert style. */
  overlapIds: Set<string>;
  /** Ids of elements too close to a duct — drawn with an orange caution style. */
  tightIds: Set<string>;
  /** Clicked an entity; `additive` (Shift held) toggles it in the selection. */
  onSelectEntity: (meta: Selection, additive: boolean) => void;
  /** Clicked empty space — clear the selection. */
  onClearSelection: () => void;
  /** Shift+drag rubber-band finished — add these to the selection (union). */
  onMarquee: (sels: Selection[]) => void;
  onMove: (kind: EntityKind, id: string, x_mm: number, y_mm: number) => void;
  onZoomChange: (zoom: number) => void;
  /** Duct resized by dragging an edge: new top-left + new box size (mm). */
  onResizeDuct: (id: string, x_mm: number, y_mm: number, boxW: number, boxH: number) => void;
  /** An end of a DIN rail was dragged: from here to there, along the rail (mm). */
  onResizeRail: (id: string, from: number, to: number) => void;
  /** A library part dropped onto the canvas at (x_mm, y_mm). */
  onDropPart: (libKey: string, x_mm: number, y_mm: number) => void;
  /** Clicked a row dimension — open an inline editor at the cursor. */
  onEditRow: (index: number, clientX: number, clientY: number) => void;
  /** The length of every duct stands on it, and that of a DIN rail under its parts: for checking, in no file. */
  lengths: boolean;
  /** Clicked the length of this duct or rail. */
  onEditLength: (id: string, clientX: number, clientY: number) => void;
}

/** offX/offY: model-origin minus rect-origin, for entities whose interactive rect
 *  is a bbox that doesn't start at the model position (a set with a rail-offset cap). */
type Meta = { id: string; kind: EntityKind; offX?: number; offY?: number };

/** What an object on the canvas is there for. */
interface Role {
  /** it is this thing: select, drag */
  data?: Meta;
  /** it belongs to the thing with this id (tag, name, piece of a set, label) and goes where that goes */
  of?: string;
  /** where it was drawn, before any drag */
  home?: { x: number; y: number };
  /** click opens the row height with this number */
  rowdim?: { index: number };
  /** click opens the length of this duct or rail */
  length?: { id: string };
  /** only for a moment: guide line while dragging, frame of a selection */
  brief?: "guide" | "selected";
}
const role = (o: FabricObject | undefined): Role => (o ?? {}) as Role;

/** Least width of the outline of a part or a set on the screen (px). */
const OUTLINE_PX = 0.8;

/** The note at the mouse says the same as a text that is too small. */
class SmallText extends FabricText {
  override render(ctx: CanvasRenderingContext2D): void {
    if (this.fontSize * (this.canvas?.getZoom() ?? 1) >= READABLE_PX) super.render(ctx);
  }
}

/** A nut of the cabinet, behind the panel. Its line and its short dashes (px) are the same at every zoom. */
class Nut extends Circle {
  override _renderStroke(ctx: CanvasRenderingContext2D): void {
    const px = 1 / (this.canvas?.getZoom() ?? 1);
    this.strokeWidth = 1.2 * px;
    this.strokeDashArray = [2.5 * px, 2 * px];
    super._renderStroke(ctx);
  }
}

/** What people see of a DIN rail. Its lines are never thinner than those of the parts. */
class RailLines extends Path {
  override _renderStroke(ctx: CanvasRenderingContext2D): void {
    this.strokeWidth = Math.max(0.3, OUTLINE_PX / (this.canvas?.getZoom() ?? 1));
    super._renderStroke(ctx);
  }
}

/** The length of a duct or a rail, in a frame. */
class LengthTag extends FabricText {
  override _renderBackground(ctx: CanvasRenderingContext2D): void {
    const w = this.width + 0.5 * this.fontSize, h = 1.3 * this.fontSize;
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = LENGTH_BLUE;
    ctx.lineWidth = 0.05 * this.fontSize;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 0.2 * this.fontSize);
    ctx.fill();
    ctx.stroke();
  }
}
const LENGTH_BLUE = "#1d4ed8";

const EQUIP_OPTS = {
  // Fabric v6 defaults origin to center; we position everything by its TOP-LEFT
  // (matching the model + the SVG renderer), so pin origin explicitly.
  originX: "left" as const,
  originY: "top" as const,
  hasControls: false, // no resize/rotate handles — size is mm-typed only
  lockScalingX: true,
  lockScalingY: true,
  lockRotation: true,
  borderColor: "#2f6fed",
};

/** Re-apply zoom keeping the content point under (ax,ay) fixed (ax/ay in canvas px). */
function applyZoom(canvas: Canvas, z: number, ax: number, ay: number) {
  const vpt = canvas.viewportTransform.slice() as [number, number, number, number, number, number];
  const old = vpt[0];
  const cx = (ax - vpt[4]) / old;
  const cy = (ay - vpt[5]) / old;
  vpt[0] = z; vpt[3] = z;
  vpt[4] = ax - cx * z;
  vpt[5] = ay - cy * z;
  canvas.setViewportTransform(vpt);
}

export default function FabricStage(props: Props) {
  const { model, library, zoom, selectedIds, fitNonce, overlapIds, tightIds, lengths } = props;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const elRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<Canvas | null>(null);
  // latest values for event handlers without re-binding. The ref is read only
  // inside Fabric event callbacks (mouse:moving/up), never during render, so the
  // "update ref during render" warning doesn't apply here.
  const ref = useRef(props);
  // eslint-disable-next-line react-hooks/refs
  ref.current = props;
  const picturesRef = useRef<PartPictures | null>(null);
  const nuts = useMemo(() => nutsBehind(model), [model]);
  /** the note at the mouse; it is old when the drawing or the zoom has changed since */
  const [tip, setTip] = useState<{ hint: Hint; x: number; y: number; right: number; model: LayoutModel; zoom: number } | null>(null);
  /** The whole plate is in sight, and nobody has moved the view since. Then it stays so when the window changes. */
  const fitted = useRef(true);

  function fitToView() {
    fitted.current = true;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cw = canvas.getWidth();
    const ch = canvas.getHeight();
    const W = contentWidth(ref.current.model); // with the sizes beside the plate
    const H = contentHeight(ref.current.model, ref.current.library);
    if (cw <= 1 || ch <= 1) return;
    const pad = 24;
    const z = clampZoom(Math.min((cw - 2 * pad) / W, (ch - 2 * pad) / H));
    canvas.setViewportTransform([z, 0, 0, z, (cw - W * z) / 2 + contentLeft() * z, (ch - H * z) / 2]);
    canvas.requestRenderAll();
    ref.current.onZoomChange(z);
  }

  /**
   * Reflect the current selection WITHOUT recreating objects (so it never
   * interrupts a drag): a single selection uses Fabric's active object (border +
   * duct handles); multiple show dashed overlays. Re-applied after a rebuild too.
   */
  function applySelection(canvas: Canvas) {
    canvas.remove(...canvas.getObjects().filter((o) => role(o).brief === "selected"));
    const ids = ref.current.selectedIds;
    const sel = new Set(ids);
    const objs = canvas.getObjects().filter((o) => sel.has(role(o).data?.id ?? ""));
    if (ids.length === 1 && objs[0]) {
      if (canvas.getActiveObject() !== objs[0]) canvas.setActiveObject(objs[0]);
    } else {
      if (canvas.getActiveObject()) canvas.discardActiveObject();
      for (const o of objs) {
        const hl = new Rect({
          left: o.left, top: o.top,
          width: (o.width ?? 0) * (o.scaleX ?? 1), height: (o.height ?? 0) * (o.scaleY ?? 1),
          originX: "left", originY: "top",
          fill: "transparent", stroke: "#2f6fed", strokeWidth: 1.5, strokeDashArray: [5, 4],
          selectable: false, evented: false,
        });
        canvas.add(Object.assign(hl, { brief: "selected", of: role(o).data!.id, home: { x: hl.left, y: hl.top } } satisfies Role));
      }
    }
  }

  // init once
  useEffect(() => {
    const canvas = new Canvas(elRef.current!, {
      selection: false,
      preserveObjectStacking: true,
      enablePointerEvents: true, // a finger is told like a mouse, with a place on the page
      backgroundColor: "#eef0f2",
    });
    canvasRef.current = canvas;
    const pictures = new PartPictures(() => canvas.requestRenderAll());
    picturesRef.current = pictures;
    canvas.on("before:render", () => pictures.startFrame());
    canvas.on("after:render", () => { if (pictures.waiting) canvas.requestRenderAll(); });

    const wrap = wrapRef.current!;
    const sizeToWrap = () => {
      canvas.setDimensions({ width: wrap.clientWidth, height: wrap.clientHeight });
      if (fitted.current) fitToView();
      canvas.requestRenderAll();
    };
    sizeToWrap();
    const ro = new ResizeObserver(sizeToWrap);
    ro.observe(wrap);

    // transient snap guides (orange seam + rail centerline)
    const clearGuides = () => {
      canvas.remove(...canvas.getObjects().filter((o) => role(o).brief === "guide"));
    };
    const drawGuides = (seamX: number | null, railY: number | null) => {
      const W = ref.current.model.plate.width_mm;
      const H = ref.current.model.plate.height_mm;
      const mk = (props: object) => Object.assign(
        new Rect({ fill: "#e08600", selectable: false, evented: false, originX: "left", originY: "top", ...props }), { brief: "guide" } satisfies Role);
      if (seamX !== null) canvas.add(mk({ left: seamX - 0.3, top: 0, width: 0.6, height: H }));  // seam (vertical)
      if (railY !== null) canvas.add(mk({ left: 0, top: railY - 0.3, width: W, height: 0.6 }));   // rail centerline (horizontal)
    };

    // all that belongs to a dragged part goes with it: its tag, name and labels, the pieces of a set, and the part
    // it is paired with (stopper + label plate) with all of that
    const follow = (t: FabricObject) => {
      const { data, home } = role(t);
      if (!data || !home) return;
      const m = ref.current.model;
      const pair = m.elements.find((e) => e.id === data.id)?.pair_id;
      const ids = new Set(pair ? m.elements.filter((e) => e.pair_id === pair).map((e) => e.id) : [data.id]);
      const dx = t.left - home.x, dy = t.top - home.y;
      for (const o of canvas.getObjects()) {
        const r = role(o);
        if (o === t || !r.home || !(ids.has(r.data?.id ?? "") || ids.has(r.of ?? ""))) continue;
        o.set({ left: r.home.x + dx, top: r.home.y + dy });
        o.setCoords();
      }
    };

    // move snapping (object space = mm): rail-snap to a neighbour, else grid
    const snap = (t: FabricObject) => {
      clearGuides();
      const meta = role(t).data;
      if (ref.current.alignEnabled && meta?.kind === "duct") {
        const s = snapDuct(ref.current.model, meta.id, t.left ?? 0, t.top ?? 0);
        if (s) {
          t.set({ left: s.x, top: s.y });
          drawGuides(s.vGuide, s.hGuide);
          return;
        }
      }
      if (ref.current.alignEnabled && (meta?.kind === "element" || meta?.kind === "group")) {
        const { model, library } = ref.current, now = moveEntity(model, meta.kind, meta.id, t.left + (meta.offX ?? 0), t.top + (meta.offY ?? 0));
        const s = meta.kind === "element" ? computeSnap(model, library, meta.id, t.left, t.top, detectRows(model)) : null, rail = snapToRail(now, library, meta.id);
        if (rail?.upright) {
          t.set({ left: rail.x, top: rail.y });
          drawGuides(rail.at, null);
        } else if (rail || s) {
          t.set({ left: s?.x ?? t.left, top: rail?.y ?? s?.y }); // a rail that is there wins over the middle of the row
          drawGuides(s?.seamX ?? null, rail?.at ?? s?.railY ?? null);
        }
      }
    };
    canvas.on("object:moving", ({ target }) => { snap(target); follow(target); });
    // the text of a duct stays in its middle while the duct is made longer or wider
    canvas.on("object:scaling", ({ target: t }) => {
      const id = role(t).data?.id, d = ref.current.model.ducts.find((o) => o.id === id), rail = ref.current.model.rails?.find((o) => o.id === id);
      if (rail) {
        canvas.getObjects().find((o) => role(o).length?.id === id)?.set({ text: String(+(isUpright(rail.rot_deg) ? t.height * t.scaleY : t.width * t.scaleX).toFixed(1)) });
        return;
      }
      const text = canvas.getObjects().find((o) => role(o).of === id), number = canvas.getObjects().find((o) => role(o).length?.id === id);
      text?.set({ left: t.left + (t.width * t.scaleX) / 2, top: t.top + (t.height * t.scaleY) / 2 });
      if (!d || !number) return;
      const now = ductLength({ ...d, x_mm: t.left, y_mm: t.top, ...ductDimsFromBox(d.rot_deg, t.width * t.scaleX, t.height * t.scaleY) });
      if (text !== number) text?.set({ visible: !now.alone });
      number.set({ text: now.text, left: now.x, top: now.y });
    });
    canvas.on("object:modified", (e) => {
      const t = e.target;
      const { data: meta, home } = role(t);
      if (!meta) return;
      const scaled = Math.abs((t.scaleX ?? 1) - 1) > 1e-4 || Math.abs((t.scaleY ?? 1) - 1) > 1e-4;
      if (!scaled && t.left === home?.x && t.top === home.y) return; // back where it was: no change, no Undo step
      if (meta.kind === "duct" && scaled) {
        const boxW = (t.width ?? 0) * (t.scaleX ?? 1);
        const boxH = (t.height ?? 0) * (t.scaleY ?? 1);
        ref.current.onResizeDuct(meta.id, +(t.left ?? 0).toFixed(2), +(t.top ?? 0).toFixed(2), boxW, boxH);
      } else if (meta.kind === "rail" && scaled) {
        const [from, long] = Math.abs(t.scaleY - 1) > 1e-4 ? [t.top, t.height * t.scaleY] : [t.left, t.width * t.scaleX];
        ref.current.onResizeRail(meta.id, +from.toFixed(2), +(from + long).toFixed(2));
      } else {
        ref.current.onMove(meta.kind, meta.id,
          +((t.left ?? 0) + (meta.offX ?? 0)).toFixed(2),
          +((t.top ?? 0) + (meta.offY ?? 0)).toFixed(2));
      }
    });
    // wheel = zoom at cursor
    canvas.on("mouse:wheel", (opt) => {
      const ev = opt.e as WheelEvent;
      ev.preventDefault();
      ev.stopPropagation();
      const next = clampZoom(canvas.getZoom() * 0.999 ** ev.deltaY);
      fitted.current = false;
      applyZoom(canvas, next, ev.offsetX, ev.offsetY);
      canvas.requestRenderAll();
      ref.current.onZoomChange(next); // App state stays in sync; effect below no-ops
    });

    // drag empty space = pan; SHIFT+drag empty space = marquee (rubber-band select)
    let panning = false;
    let numberPress: { open: (x: number, y: number) => void; x: number; y: number } | null = null; // pressed on a row dimension, or on the length of a duct
    let lastX = 0;
    let lastY = 0;
    let tap: { meta?: Meta; x: number; y: number } | null = null; // a finger came down: a tap, or it wants to push
    const startPan = (e: MouseEvent) => {
      panning = true;
      canvas.setCursor("grabbing");
      lastX = e.clientX;
      lastY = e.clientY;
    };
    // marquee state: start point in scene (mm) coords + the overlay rect
    let marqueeFrom: { x: number; y: number } | null = null;
    let marqueeRect: Rect | null = null;
    const sceneXY = (e: MouseEvent) => {
      const p = canvas.getScenePoint(e);
      return { x: p.x, y: p.y };
    };
    /** the note for the thing under the mouse, or under a finger that tapped it */
    const noteAt = (meta: Meta | undefined, e: MouseEvent) => {
      const { model, library } = ref.current;
      const hint = meta && hintFor(model, library, meta.kind, meta.id, sceneXY(e).x);
      if (!hint) return null;
      const [z, , , , x0, y0] = canvas.viewportTransform;
      // in sight also when the part is larger than the window
      return { hint, model, zoom: z, x: (hint.box.x + hint.box.w / 2) * z + x0, y: Math.max(hint.box.y * z + y0, 36), right: canvas.width - 4 };
    };
    canvas.on("mouse:out", ({ e }) => { if ((e as PointerEvent).pointerType !== "touch") setTip(null); }); // a finger is always "out" after a tap
    canvas.on("mouse:down", (opt) => {
      setTip(null);
      const { rowdim, length } = role(opt.target);
      if (rowdim || length) {
        // the box opens on release: the press itself takes the focus away again, which closed it at once
        const ev = opt.e as MouseEvent;
        numberPress = { open: (x, y) => (rowdim ? ref.current.onEditRow(rowdim.index, x, y) : ref.current.onEditLength(length!.id, x, y)), x: ev.clientX, y: ev.clientY };
        return; // don't pan or change selection
      }
      const meta = role(opt.target).data;
      const press = opt.e as PointerEvent;
      if (press.pointerType === "touch" && !ref.current.selectedIds.includes(meta?.id ?? "")) {
        // A finger that pushes the drawing would take along the part it starts on. So a tap selects, and only what is
        // selected can be dragged.
        if (canvas._currentTransform) canvas.endCurrentTransform(press);
        applySelection(canvas);
        tap = { meta, x: press.clientX, y: press.clientY };
        startPan(press);
        return;
      }
      if (meta) {
        // selection is driven here (not Fabric's group selection): Shift = additive
        ref.current.onSelectEntity(meta, !!(opt.e as MouseEvent).shiftKey);
      }
      if (!opt.target) {
        const ev = opt.e as MouseEvent;
        if (ev.shiftKey) {
          // start the rubber-band; selection is added on mouse:up (union)
          marqueeFrom = sceneXY(ev);
          return;
        }
        ref.current.onClearSelection();
        startPan(ev);
      }
    });
    canvas.on("mouse:move", (opt) => {
      const e = opt.e as MouseEvent;
      if (marqueeFrom) {
        const cur = sceneXY(e);
        // CAD convention hint: L→R window = solid blue, R→L crossing = dashed green
        const crossing = cur.x < marqueeFrom.x;
        if (!marqueeRect) {
          marqueeRect = new Rect({
            selectable: false, evented: false, originX: "left", originY: "top",
            strokeUniform: true, strokeWidth: 1,
          });
          canvas.add(marqueeRect);
        }
        marqueeRect.set({
          left: Math.min(marqueeFrom.x, cur.x), top: Math.min(marqueeFrom.y, cur.y),
          width: Math.abs(cur.x - marqueeFrom.x), height: Math.abs(cur.y - marqueeFrom.y),
          fill: crossing ? "rgba(26,127,55,0.08)" : "rgba(47,111,237,0.08)",
          stroke: crossing ? "#1a7f37" : "#2f6fed",
          strokeDashArray: crossing ? [4, 3] : undefined,
        });
        canvas.requestRenderAll();
        return;
      }
      if (!panning) {
        const next = e.buttons === 0 ? noteAt(role(opt.target).data, e) : null;
        setTip((now) => (now && next && now.model === next.model && now.x === next.x && now.y === next.y && now.hint.tag === next.hint.tag ? now : next));
        return;
      }
      fitted.current = false;
      const vpt = canvas.viewportTransform;
      vpt[4] += e.clientX - lastX;
      vpt[5] += e.clientY - lastY;
      canvas.setViewportTransform(vpt);
      lastX = e.clientX;
      lastY = e.clientY;
    });
    canvas.on("mouse:up", (opt) => {
      if (marqueeFrom) {
        const to = sceneXY(opt.e as MouseEvent);
        if (marqueeRect) { canvas.remove(marqueeRect); marqueeRect = null; }
        // ignore a shift+click without a drag (< 2mm) — that's entity toggling
        if (Math.abs(to.x - marqueeFrom.x) > 2 || Math.abs(to.y - marqueeFrom.y) > 2) {
          ref.current.onMarquee(
            marqueeSelect(ref.current.model, ref.current.library, marqueeFrom.x, marqueeFrom.y, to.x, to.y),
          );
        }
        marqueeFrom = null;
        canvas.requestRenderAll();
        return;
      }
      if (numberPress) {
        const { open, x, y } = numberPress;
        const ev = opt.e as MouseEvent;
        numberPress = null;
        if (Math.hypot(ev.clientX - x, ev.clientY - y) < 6) open(x, y); // a click, not a drag
        return;
      }
      const e = opt.e as MouseEvent;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8) {
        if (tap.meta) ref.current.onSelectEntity(tap.meta, false);
        else ref.current.onClearSelection();
        setTip(noteAt(tap.meta, e));
      }
      tap = null;
      panning = false;
      clearGuides();
      canvas.requestRenderAll();
    });

    const noFingers = onTwoFingers(wrap, () => {
      panning = false;
      tap = marqueeFrom = numberPress = null;
      setTip(null);
      const t = canvas._currentTransform?.target;
      if (t) {
        const { home } = role(t);
        if (home) t.set({ left: home.x, top: home.y, scaleX: 1, scaleY: 1 });
        follow(t);
        canvas.endCurrentTransform();
      }
      clearGuides();
    }, (before, now) => {
      fitted.current = false;
      const [scale, , , , x, y] = canvas.viewportTransform;
      const v = pinchStep({ scale, x, y }, before, now, { min: MIN_ZOOM, max: MAX_ZOOM });
      canvas.setViewportTransform([v.scale, 0, 0, v.scale, v.x, v.y]);
      canvas.requestRenderAll();
      ref.current.onZoomChange(v.scale);
    });

    return () => {
      noFingers();
      ro.disconnect();
      canvas.dispose();
      canvasRef.current = null;
    };
  }, []);

  // apply zoom from the buttons (skip if already applied by the wheel handler)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (Math.abs(canvas.getZoom() - zoom) < 1e-6) return;
    fitted.current = false;
    applyZoom(canvas, zoom, canvas.getWidth() / 2, canvas.getHeight() / 2);
    canvas.requestRenderAll();
  }, [zoom]);

  // fit-to-view on demand
  useEffect(() => { if (fitNonce > 0) fitToView(); }, [fitNonce]);
  // another plate size: still the whole plate, if it was so before
  useEffect(() => { if (fitted.current) fitToView(); }, [model.plate.width_mm, model.plate.height_mm]);

  // rebuild objects whenever the model changes (does NOT touch zoom/pan)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.remove(...canvas.getObjects());
    const pictures = picturesRef.current!;
    /** put it on the canvas, with what it is there for */
    const add = (o: FabricObject, what: Role = {}) => canvas.add(Object.assign(o, what, { home: { x: o.left, y: o.top } }));

    const W = model.plate.width_mm;
    const H = model.plate.height_mm;
    add(new Rect({
      left: 0, top: 0, width: W, height: H, fill: "#fafafa", stroke: "#000", strokeWidth: 0.8,
      selectable: false, evented: false, originX: "left", originY: "top",
    }));

    // alert styles: red = overlapping something; orange = too close to a duct
    const styleFor = (id: string) =>
      overlapIds.has(id) ? { stroke: "#e00000", strokeWidth: 1.2, fill: "#fde2e2" }
        : tightIds.has(id) ? { stroke: "#e08600", strokeWidth: 1.0, fill: "#fff3e0" }
          : {};

    // a size nobody confirmed is drawn dashed (same dashes as the exports)
    const dashFor = (key: string) => (sizeUnconfirmed(library[key]) ? { strokeDashArray: [...UNCONFIRMED_DASH_MM] } : {});

    for (const d of model.ducts) {
      if (!ductDrawable(d)) continue; // a red mark takes its place, see below
      const horizontal = d.rot_deg % 180 === 0;
      const w = horizontal ? d.length_mm : d.width_mm;
      const h = horizontal ? d.width_mm : d.length_mm;
      const ductRect = new Rect({
        left: d.x_mm, top: d.y_mm, width: w, height: h, originX: "left", originY: "top",
        fill: "#eef3ff", stroke: "#3559b3", strokeWidth: 0.4,
        hasControls: true, lockRotation: true, lockScalingFlip: true,
        borderColor: "#3559b3", cornerColor: "#3559b3", cornerSize: 9, transparentCorners: false,
        ...styleFor(d.id),
      });
      // edge handles only: drag the ends for length, the sides for thickness
      ductRect.setControlsVisibility({ mtr: false, tl: false, tr: false, bl: false, br: false, ml: true, mr: true, mt: true, mb: true });
      add(ductRect, { data: { id: d.id, kind: "duct" } });
      // label on the canvas too, matching the export: "WIRE DUCT 40X60 MM"
      const { text, em } = ductText(d), number = lengths ? ductLength(d) : null;
      if (!number?.alone) add(new Textbox(text, {
        left: d.x_mm + w / 2, top: d.y_mm + h / 2,
        originX: "center", originY: "center",
        width: horizontal ? w : h, fontSize: em,
        fontFamily: "Arial", textAlign: "center", angle: horizontal ? 0 : VERTICAL_TEXT_DEG,
        selectable: false, evented: false,
      }), { of: d.id });
      // in front of it, so it can be clicked; its frame is larger than the text
      if (number) {
        add(new LengthTag(number.text, {
          left: number.x, top: number.y, originX: "center", originY: "center", angle: number.turn ? VERTICAL_TEXT_DEG : 0,
          fontSize: number.em, fontFamily: "Arial", fontWeight: "bold", fill: LENGTH_BLUE, objectCaching: false, padding: 0.25 * number.em,
          selectable: false, hoverCursor: "pointer",
        }), { of: d.id, length: { id: d.id } });
      }
    }

    // DIN rails: the parts hide them. Its ends can be dragged; the whole rail only when nothing is on it
    for (const { id, path } of railLines(model, library)) {
      add(new RailLines(path, { originX: "left", originY: "top", fill: null, stroke: "#4b5563", strokeWidth: 0.3, objectCaching: false, selectable: false, evented: false }), { of: id });
    }
    for (const r of railsIn(model)) {
      const box = railBox(r), up = isUpright(r.rot_deg), fixed = railHasParts(model, library, r);
      const rect = new Rect({
        left: box.x, top: box.y, width: box.w, height: box.h, originX: "left", originY: "top", fill: "transparent", strokeWidth: 0,
        hasControls: true, lockRotation: true, lockScalingFlip: true, lockMovementX: fixed, lockMovementY: fixed, hoverCursor: fixed ? "pointer" : "move",
        borderColor: LENGTH_BLUE, cornerColor: LENGTH_BLUE, cornerSize: 9, transparentCorners: false,
      });
      rect.setControlsVisibility({ mtr: false, tl: false, tr: false, bl: false, br: false, ml: !up, mr: !up, mt: up, mb: up });
      add(rect, { data: { id: r.id, kind: "rail" } });
    }
    const beside = tagsBeside(model, library);
    /** A tag at the left of its part, where the next part is above it. */
    const tagAtLeft = (text: string, x: number, y: number, h: number, cap: number) => new SmallText(text, {
      fontSize: besideTagMm(h, cap), fontFamily: "Arial", fill: "#111", selectable: false, evented: false, originX: "right", originY: "center", left: x - TAG_GAP_MM, top: y + h / 2,
    });

    for (const g of model.groups) {
      const item = library[g.lib_key];
      const layout = groupLayout(g, library);
      if (!layout) continue; // a red mark takes its place
      // one interactive rect spanning the whole run (incl. caps) = the drag/select target
      add(new PartBox({
        left: layout.bbox.x, top: layout.bbox.y, width: layout.bbox.w, height: layout.bbox.h,
        // no frame when a piece is dashed: it would hide the dashes, and the exports draw none
        fill: "#ffffff", stroke: layout.pieces.some((p) => sizeUnconfirmed(library[p.lib_key])) ? null : "#222",
        strokeWidth: 0.4, ...EQUIP_OPTS, ...styleFor(g.id),
      }, null, 0, OUTLINE_PX), { data: { id: g.id, kind: "group", offX: +(g.x_mm - layout.bbox.x).toFixed(2), offY: +(g.y_mm - layout.bbox.y).toFixed(2) } });
      // the pieces (members + caps) with their drawings and the member auto-numbers, matching the exports
      const capMm = tagFontMm(item.band);
      for (const p of layout.pieces) {
        add(new PartBox({
          left: p.x_mm, top: p.y_mm, width: p.w, height: p.h,
          fill: "transparent", stroke: "#222", strokeWidth: 0.3, ...dashFor(p.lib_key),
          selectable: false, evented: false, originX: "left", originY: "top",
        }, pictures.of(library[p.lib_key]), g.rot_deg), { of: g.id });
        if (p.kind === "member" && g.tag_start) {
          const t = stepTag(g.tag_start, (p.index ?? 0) * g.tag_step);
          const th = Math.max(1.5, Math.min(capMm, (0.92 * p.w) / (Math.max(1, t.length) * 0.62)));
          if (beside.has(g.id)) add(tagAtLeft(t, p.x_mm, p.y_mm, p.h, capMm), { of: g.id });
          else add(new SmallText(t, {
            fontSize: th, fontFamily: "Arial", fill: "#111",
            selectable: false, evented: false,
            originX: "center", originY: "bottom",
            left: p.x_mm + p.w / 2, top: p.y_mm - TAG_GAP_MM,
          }), { of: g.id });
        }
      }
    }

    for (const el of model.elements) {
      const item = library[el.lib_key];
      if (!drawable(item)) continue; // a red mark takes its place
      const f = rotatedFootprint(libItemSize(item), el.rot_deg);
      add(new PartBox({
        left: el.x_mm, top: el.y_mm, width: f.w, height: f.h,
        fill: "#ffffff", stroke: "#222", strokeWidth: 0.4, ...dashFor(el.lib_key), ...EQUIP_OPTS, ...styleFor(el.id),
      }, pictures.of(item), el.rot_deg, OUTLINE_PX), { data: { id: el.id, kind: "element" } });
      if (el.tag && item.source === "rect" && item.label_plate) {
        // marker plate: tag centered + vertical, fit to the plate so a long label stays inside
        const s = libItemSize(item);
        add(new SmallText(el.tag, {
          fontSize: fitFontSize(el.tag, s.h, s.w), fontFamily: "Arial", fill: "#111",
          selectable: false, evented: false,
          originX: "center", originY: "center",
          left: el.x_mm + f.w / 2, top: el.y_mm + f.h / 2,
          angle: el.rot_deg + VERTICAL_TEXT_DEG,
        }), { of: el.id });
      } else if (el.tag && beside.has(el.id)) {
        add(tagAtLeft(el.tag, el.x_mm, el.y_mm, f.h, tagFontMm(item.band)), { of: el.id });
      } else if (el.tag) {
        // small, centered, horizontal tag by category — shrink to fit if it'd overflow
        const cap = tagFontMm(item.band);
        const tagH = Math.max(1.5, Math.min(cap, (0.92 * f.w) / (Math.max(1, el.tag.length) * 0.62)));
        add(new SmallText(el.tag, {
          fontSize: tagH, fontFamily: "Arial", fill: "#111",
          selectable: false, evented: false,
          originX: "center", originY: "bottom",
          left: el.x_mm + f.w / 2, top: el.y_mm - TAG_GAP_MM,
        }), { of: el.id });
      }
      // custom/generic placeholder: model/part-no centered inside, auto-fit to the box
      if (item.source === "rect" && item.custom && item.name) {
        add(new SmallText(item.name, {
          fontSize: fitFontSize(item.name, f.w, f.h), fontFamily: "Arial", fill: "#111",
          selectable: false, evented: false,
          originX: "center", originY: "center",
          left: el.x_mm + f.w / 2, top: el.y_mm + f.h / 2,
        }), { of: el.id });
      }
    }

    // how long the rails are, from end to end under their parts
    if (lengths) for (const r of railsIn(model)) {
      const { text, em, upright, across: a, from, to } = railLength(model, library, r), T = 5, blue = { stroke: LENGTH_BLUE, strokeWidth: 0.8, selectable: false, evented: false };
      const line = (x1: number, y1: number, x2: number, y2: number) => add(new Line(upright ? [y1, x1, y2, x2] : [x1, y1, x2, y2], blue), { of: r.id });
      line(from, a, to, a);
      line(from, a - T, from, a + T);
      line(to, a - T, to, a + T);
      const mid = (from + to) / 2;
      add(new LengthTag(text, {
        left: upright ? a : mid, top: upright ? mid : a, originX: "center", originY: "center", angle: upright ? VERTICAL_TEXT_DEG : 0,
        fontSize: em, fontFamily: "Arial", fontWeight: "bold", fill: LENGTH_BLUE, objectCaching: false, padding: 0.25 * em, selectable: false, hoverCursor: "pointer",
      }), { of: r.id, length: { id: r.id } });
    }

    // stopper labels — selectable + draggable (drop -> offset from anchor)
    for (const l of model.labels) {
      const host = anchorHost(model, l.anchor);
      if (!host) continue;
      const t = new FabricText(l.text, {
        left: host.x_mm + l.dx_mm, top: host.y_mm + l.dy_mm,
        fontSize: LABEL_FONT_MM, fontFamily: "Arial", fill: "#1a7f37", angle: l.rot_deg,
        originX: "left", originY: "top",
        hasControls: false, lockScalingX: true, lockScalingY: true, lockRotation: true,
        borderColor: "#2f6fed",
      });
      add(t, { data: { id: l.id, kind: "label" }, of: l.anchor.split(":")[1] });
    }

    // in front of ducts and parts, so that you see what is on a nut
    for (const n of nuts) {
      add(new Nut({
        left: n.x_mm, top: n.y_mm, radius: n.d_mm / 2, originX: "center", originY: "center",
        fill: "transparent", stroke: "#6b7280", objectCaching: false, selectable: false, evented: false,
      }));
    }

    // mistakes, on top of everything. A whole mark is the thing itself: select, drag, delete.
    for (const m of marks(model, library)) {
      const box = new Rect({ left: m.box.x, top: m.box.y, width: m.box.w, height: m.box.h, ...MARK_STYLE, ...EQUIP_OPTS });
      if (m.whole) add(box, { data: { id: m.id, kind: m.kind } });
      else add(box.set({ selectable: false, evented: false }), { of: m.id });
      for (const t of m.texts) {
        add(new SmallText(t.text, {
          left: t.cx, top: t.cy, originX: "center", originY: "center", fontSize: t.em, fontFamily: "Arial",
          fill: MARK_STYLE.stroke, selectable: false, evented: false,
        }), { of: m.id });
      }
    }

    if (unconfirmedKeys(model, library).size > 0) {
      const note = unconfirmedNote(nuts);
      add(new FabricText(note, {
        left: 0, top: model.plate.height_mm + NOTE_AT_MM, originX: "left", originY: "center",
        fontSize: noteFontMm(model.plate.width_mm, note), fontFamily: "Arial", fill: "#111", selectable: false, evented: false,
      }));
    }

    // the size of the plate at the left and below (non-interactive)
    const lopt = { stroke: "#333", strokeWidth: 0.4, selectable: false, evented: false };
    const topt = { fontSize: DIM_TEXT_MM, fontFamily: "Arial", fill: "#111", selectable: false, evented: false };
    const tick = (x: number, y: number) => add(new Line([x - 3, y + 3, x + 3, y - 3], lopt)); // architectural: a short 45° stroke
    for (const { value, lines, tips, text } of plateDims(model)) {
      for (const l of lines) add(new Line([l.x1, l.y1, l.x2, l.y2], lopt));
      for (const t of tips) tick(t.x, t.y);
      add(new FabricText(String(+value.toFixed(2)), { ...topt, left: text.x, top: text.y, originX: "center", originY: "bottom", angle: text.turn }));
    }

    // row-height dimensions in the right margin (non-interactive)
    for (const d of rowDims(model)) {
      add(new Line([d.plateRightX, d.topY, d.extEndX, d.topY], lopt));
      add(new Line([d.plateRightX, d.bottomY, d.extEndX, d.bottomY], lopt));
      add(new Line([d.dimX, d.topY, d.dimX, d.bottomY], lopt));
      tick(d.dimX, d.topY);
      tick(d.dimX, d.bottomY);
      add(new FabricText(String(d.value), { ...topt, left: d.textX, top: d.midY, originX: "left", originY: "center" }));
      // invisible click target over the whole dimension strip → inline edit
      add(new Rect({
        left: d.plateRightX, top: d.topY, width: d.textX + 50 - d.plateRightX, height: d.bottomY - d.topY,
        originX: "left", originY: "top", fill: "rgba(47,111,237,0.001)",
        selectable: false, evented: true, hoverCursor: "pointer",
      }), { rowdim: { index: d.index } });
    }

    applySelection(canvas); // re-apply selection visuals onto the fresh objects
    canvas.requestRenderAll();
    // NOTE: selectedIds is intentionally NOT a dependency — selection changes must
    // not recreate objects (that interrupts an in-progress drag). See the effect below.
  }, [model, library, overlapIds, tightIds, nuts, lengths]);

  // update selection visuals on selection change, without recreating objects
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    applySelection(canvas);
    canvas.requestRenderAll();
    // selection-only: deliberately independent of model/library so it never rebuilds objects
  }, [selectedIds]);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const libKey = e.dataTransfer.getData("text/lib-key");
    const canvas = canvasRef.current;
    if (!libKey || !canvas || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const vpt = canvas.viewportTransform;
    const mmX = (px - vpt[4]) / vpt[0];
    const mmY = (py - vpt[5]) / vpt[3];
    ref.current.onDropPart(libKey, +mmX.toFixed(2), +mmY.toFixed(2));
  }

  return (
    <div ref={wrapRef} className="canvas-wrap"
      onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
      <canvas ref={elRef} />
      {tip && tip.model === model && tip.zoom === zoom && (
        <div className="tip" style={{ // above the middle of the part, but never cut on the left or right
          left: tip.x, top: tip.y, transform: `translate(min(max(-50%, ${4 - tip.x}px), ${tip.right - tip.x}px - 100%), calc(-100% - 6px))`,
        }}>{tip.hint.tag && <b>{tip.hint.tag}</b>} {tip.hint.name}</div>
      )}
    </div>
  );
}
