/**
 * Zoom and pan of a drawing in a box of the page: the wheel zooms where the mouse is, one pointer pans, two pinch, and
 * the keys + − 0 and the arrows. All math is in ./viewport. A drawing can also be a function of the room (px) that there is
 * for it in the box: then it is arranged for that.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  coversCorner, fitAbove, fitView, FIT_PADDING, panBy, pinchStep, wheelFactor, zoomAt, zoomLimits, ZOOM_STEP,
  type Content, type Point, type Size, type View,
} from "./viewport";

const KEY_PAN_PX = 60;

interface Options {
  /** the keys work wherever the focus is, not only in the box */
  everywhere?: boolean;
  /** empty margin around the drawing, in px */
  pad?: number;
  /** so much more room under it, in px: for the zoom buttons */
  foot?: number;
  /** or only when they would lie on it: the corner at the lower right that they cover */
  corner?: Size;
  /** so many times bigger than the whole drawing is as close as it gets (else 10 px per mm) */
  closest?: number;
  /** false: the arrow keys do something else now */
  arrows?: boolean;
}

export function usePanZoom<C extends Content>(drawing: C | ((room: Size) => C), { everywhere = false, pad = FIT_PADDING, foot = 0, corner, closest, arrows = true }: Options = {}) {
  const box = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Size>({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  // until the user zooms/pans, keep re-fitting on window resize / rotation
  const touched = useRef(false);
  const pointers = useRef(new Map<number, Point>());
  const [dragging, setDragging] = useState(false);

  const content = useMemo(() => {
    if (!(drawing instanceof Function)) return drawing;
    const room = { w: vp.w - 2 * pad, h: vp.h - foot - 2 * pad }, all = drawing(room);
    return corner && coversCorner(all, vp, corner, pad) ? drawing({ ...room, h: room.h - corner.h }) : all; // arranged for the room that it gets
  }, [drawing, vp, pad, foot, corner]);
  const fit = useMemo(() => (corner ? fitAbove(content, vp, corner, pad) : fitView(content, { w: vp.w, h: vp.h - foot }, pad)), [content, vp, foot, corner, pad]);
  const limits = useMemo(() => zoomLimits(fit.scale, closest), [fit.scale, closest]);
  // listeners registered once read the latest ones through a ref
  const latest = useRef({ fit, limits, arrows });
  useEffect(() => { latest.current = { fit, limits, arrows }; }, [fit, limits, arrows]);

  // track the viewport size
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setVp({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // first view, and re-fit on resize while the user hasn't taken over
  useEffect(() => {
    if (vp.w <= 0 || vp.h <= 0) return;
    if (!touched.current) setView(fit);
  }, [fit, vp]);

  const act = useCallback((fn: (v: View) => View) => {
    touched.current = true;
    setView((v) => (v ? fn(v) : v));
  }, []);
  const fitAll = useCallback(() => { touched.current = false; setView(latest.current.fit); }, []);

  /** Where something on the screen is in the box. */
  const at = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const zoomBy = (factor: number, p: Point = { x: vp.w / 2, y: vp.h / 2 }) => act((v) => zoomAt(v, factor, p, limits));

  // wheel must be non-passive to stop the page scrolling — React's onWheel is passive
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      act((v) => zoomAt(v, wheelFactor(e.deltaY, e.deltaMode), p, latest.current.limits));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [act]);

  // ignored while typing in a control or with Ctrl/⌘, so the browser's own Ctrl± page zoom still works
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onKey = (e: Event) => {
      if (!(e instanceof KeyboardEvent) || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (e.key.startsWith("Arrow") && !latest.current.arrows) return;
      const c = { x: el.clientWidth / 2, y: el.clientHeight / 2 };
      const L = latest.current.limits;
      let fn: ((v: View) => View) | null = null;
      if (e.key === "+" || e.key === "=") fn = (v) => zoomAt(v, ZOOM_STEP, c, L);
      else if (e.key === "-" || e.key === "_") fn = (v) => zoomAt(v, 1 / ZOOM_STEP, c, L);
      else if (e.key === "ArrowLeft") fn = (v) => panBy(v, KEY_PAN_PX, 0);
      else if (e.key === "ArrowRight") fn = (v) => panBy(v, -KEY_PAN_PX, 0);
      else if (e.key === "ArrowUp") fn = (v) => panBy(v, 0, KEY_PAN_PX);
      else if (e.key === "ArrowDown") fn = (v) => panBy(v, 0, -KEY_PAN_PX);
      if (e.key === "0") { e.preventDefault(); fitAll(); return; }
      if (fn) { e.preventDefault(); act(fn); }
    };
    const from: EventTarget = everywhere ? window : el;
    from.addEventListener("keydown", onKey);
    return () => from.removeEventListener("keydown", onKey);
  }, [act, fitAll, everywhere]);

  // pointer: one pointer pans, two pointers pinch
  const pinchOf = (): { dist: number; mid: Point } | null => {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return null;
    const [a, b] = pts;
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  const down = (id: number, p: Point) => { pointers.current.set(id, p); setDragging(true); };
  const move = (id: number, p: Point) => {
    const prev = pointers.current.get(id);
    if (!prev) return;
    const before = pinchOf();
    pointers.current.set(id, p);
    if (before) {
      const after = pinchOf()!;
      act((v) => pinchStep(v, before, after, limits));
    } else {
      act((v) => panBy(v, p.x - prev.x, p.y - prev.y));
    }
  };
  const up = (id: number) => {
    pointers.current.delete(id);
    if (pointers.current.size === 0) setDragging(false);
  };

  return {
    box, vp, content, view, dragging, at, zoomBy, fitAll, down, move, up,
    /** how big it is, compared to the whole drawing in sight */
    percent: view && fit.scale > 0 ? Math.round((view.scale / fit.scale) * 100) : 100,
  };
}
export type PanZoom = ReturnType<typeof usePanZoom>;
