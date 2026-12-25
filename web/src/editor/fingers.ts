/**
 * Two fingers on the drawing zoom it and push it. While they are down, nothing else gets their moves, so no part is
 * dragged. One finger alone belongs to the canvas (FabricStage).
 */
import type { Point } from "../share/viewport";

export interface TwoFingers { dist: number; mid: Point }

/** `stop`: what one finger began was not meant (a second one came, or the system took it away). `step`: two fingers
 *  moved, places are inside `el`. Gives back how to stop listening. */
export function onTwoFingers(el: HTMLElement, stop: () => void, step: (before: TwoFingers, now: TwoFingers) => void): () => void {
  const down = new Map<number, Point>();
  let two = false; // until all fingers are up again
  const where = (): TwoFingers => {
    const [a, b] = down.values(), r = el.getBoundingClientRect();
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top } };
  };
  const press = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down.size < 2) return;
    if (!two) stop();
    two = true;
    e.stopPropagation(); // the canvas knows only the first finger
  };
  const move = (e: PointerEvent) => {
    if (!down.has(e.pointerId)) return;
    const before = down.size === 2 ? where() : null;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (before) step(before, where());
    if (two) e.stopPropagation();
  };
  const up = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return;
    if (down.size === 0) two = false;
    if (e.type !== "pointercancel") return;
    stop();
    document.dispatchEvent(new PointerEvent("pointerup", e)); // the canvas waits for "up" and doesn't know "cancel"
  };
  const all = [["pointerdown", press], ["pointermove", move], ["pointerup", up], ["pointercancel", up]] as const;
  for (const [type, f] of all) el.addEventListener(type, f, true);
  return () => { for (const [type, f] of all) el.removeEventListener(type, f, true); };
}
