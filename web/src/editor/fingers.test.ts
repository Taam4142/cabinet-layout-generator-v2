import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onTwoFingers, type TwoFingers } from "./fingers";

let el: EventTarget, seen: string[], stop: ReturnType<typeof vi.fn<() => void>>, steps: [TwoFingers, TwoFingers][], off: () => void;
/** an event of a finger; `seen` gets it only when nobody stopped it */
const finger = (type: string, pointerId: number, x: number, y: number, pointerType = "touch") =>
  el.dispatchEvent(Object.assign(new Event(`pointer${type}`), { pointerId, clientX: x, clientY: y, pointerType }));

beforeEach(() => {
  vi.stubGlobal("document", Object.assign(new EventTarget()));
  vi.stubGlobal("PointerEvent", Event);
  el = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 100, top: 50 }) });
  seen = []; steps = []; stop = vi.fn<() => void>();
  off = onTwoFingers(el as HTMLElement, stop, (a, b) => steps.push([a, b]));
  // in the page the canvas inside hears it later; one target alone knows no order, so ask the event
  for (const t of ["down", "move", "up"]) el.addEventListener(`pointer${t}`, (e) => { if (!e.cancelBubble) seen.push(`${t} ${(e as PointerEvent).pointerId}`); });
});
afterEach(() => { off(); vi.unstubAllGlobals(); });

describe("two fingers on the drawing", () => {
  it("leaves one finger and the mouse to the canvas", () => {
    finger("down", 1, 200, 200); finger("move", 1, 210, 200); finger("up", 1, 210, 200);
    finger("down", 9, 0, 0, "mouse"); finger("down", 8, 0, 0, "mouse"); finger("move", 9, 5, 5, "mouse");
    expect(seen).toEqual(["down 1", "move 1", "up 1", "down 9", "down 8", "move 9"]);
    expect(stop).not.toHaveBeenCalled();
    expect(steps).toEqual([]);
  });

  it("tells distance and middle before and after each move, inside the drawing", () => {
    finger("down", 1, 200, 250); finger("down", 2, 300, 250);
    finger("move", 2, 400, 250);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(steps).toEqual([[{ dist: 100, mid: { x: 150, y: 200 } }, { dist: 200, mid: { x: 200, y: 200 } }]]);
  });

  it("keeps the second finger and all moves from the canvas until every finger is up", () => {
    finger("down", 1, 200, 200); finger("down", 2, 300, 200); finger("move", 1, 190, 200);
    finger("up", 2, 300, 200);
    finger("move", 1, 150, 200); // one finger is still there: it doesn't begin to drag now
    finger("up", 1, 150, 200);
    expect(seen).toEqual(["down 1", "up 2", "up 1"]);
    expect(steps).toHaveLength(1);
    finger("down", 3, 200, 200); finger("move", 3, 220, 200);
    expect(seen.slice(3)).toEqual(["down 3", "move 3"]);
  });

  it("goes on with two when a third finger came and left", () => {
    finger("down", 1, 200, 200); finger("down", 2, 300, 200); finger("down", 3, 400, 200);
    finger("move", 3, 410, 200);
    expect(steps).toHaveLength(0);
    finger("up", 3, 410, 200); finger("move", 2, 310, 200);
    expect(steps).toHaveLength(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("ends what a finger began when the system takes the finger away", () => {
    const up = vi.fn();
    document.addEventListener("pointerup", up);
    finger("down", 1, 200, 200); finger("cancel", 1, 0, 0);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(up).toHaveBeenCalledTimes(1);
    finger("down", 2, 200, 200);
    expect(seen).toEqual(["down 1", "down 2"]);
  });
});
