/**
 * Uploaded parts on the canvas, with the same black lines on white as in the exports (render/embedSvg.ts).
 *
 * A real part has thousands of lines, and a layout shows it many times. So each part is drawn once into a picture that
 * fits the zoom, and every place shows that picture. Before, every drawing was read again for every place after every
 * change: with real parts one press of an arrow key stopped the editor for two seconds.
 */
import { Rect, type RectProps } from "fabric";
import type { LibItem } from "../model/types";
import { partSvg, svgUrl } from "../render/embedSvg";
import { sharpness } from "./zoom";

/** Longest side of a picture. A large part at a high zoom gets a little soft instead of filling the memory. */
const MAX_PX = 2400;
/** Time for new pictures in one frame. The others wait for the next frame, and the old ones are stretched until then. */
const FRAME_MS = 12;

/** Draws a part into the middle of the box that is being drawn, turned like the part. */
type DrawPart = (ctx: CanvasRenderingContext2D, turnDeg: number) => void;

class PartPicture {
  private readonly mayDraw: () => boolean;
  private readonly lines = new Image();
  private readonly picture = document.createElement("canvas");
  private empty = true;

  constructor(svg: string, onLoad: () => void, mayDraw: () => boolean) {
    this.mayDraw = mayDraw;
    this.lines.onload = onLoad;
    this.lines.src = svgUrl(svg);
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, turnDeg: number): void {
    if (!this.lines.complete || !this.lines.naturalWidth) return;
    const { picture } = this, t = ctx.getTransform();
    const px = Math.min(sharpness(Math.hypot(t.a, t.b)), MAX_PX / Math.max(w, h));
    const pw = Math.max(1, Math.round(w * px)), ph = Math.max(1, Math.round(h * px));
    if ((this.empty || picture.width !== pw || picture.height !== ph) && this.mayDraw()) {
      picture.width = pw; // empties it, too
      picture.height = ph;
      picture.getContext("2d")!.drawImage(this.lines, 0, 0, pw, ph);
      this.empty = false;
    }
    if (this.empty) return;
    ctx.save();
    ctx.rotate((turnDeg * Math.PI) / 180);
    ctx.globalCompositeOperation = "multiply"; // its white areas must not hide the red or orange of a warning
    ctx.drawImage(picture, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

/** All pictures of one canvas. */
export class PartPictures {
  /** a picture had no time in this frame: draw again */
  waiting = false;
  private until = 0;
  /** by the drawing itself: the same one again needs no new picture, whatever happens to the library */
  private readonly all = new Map<string, PartPicture | null>();
  private readonly redraw: () => void;

  constructor(redraw: () => void) { this.redraw = redraw; }

  startFrame(): void {
    this.until = performance.now() + FRAME_MS;
    this.waiting = false;
  }

  of(item: LibItem | undefined): DrawPart | null {
    if (item?.source !== "dxf" || !item.svg_ref) return null;
    let p = this.all.get(item.svg_ref);
    if (p === undefined) {
      const svg = partSvg(item.svg_ref, MAX_PX);
      p = svg ? new PartPicture(svg, this.redraw, () => {
        const time = performance.now() < this.until;
        if (!time) this.waiting = true;
        return time;
      }) : null;
      this.all.set(item.svg_ref, p);
    }
    const { width_mm, height_mm } = item;
    return p && ((ctx, turnDeg) => p.draw(ctx, width_mm, height_mm, turnDeg));
  }
}

/** The box of a part. The drawing is a piece of the box, so it goes where the box goes. */
export class PartBox extends Rect {
  private readonly drawPart: DrawPart | null;
  private readonly turn: number;
  private readonly leastPx: number;

  /** `leastPx`: the outline never gets thinner than this on the screen, so that parts stay in sight at a small zoom. */
  constructor(options: Partial<RectProps>, drawPart: DrawPart | null, turnDeg = 0, leastPx = 0) {
    super({ objectCaching: false, ...options }); // the picture is the cache
    this.drawPart = drawPart;
    this.turn = turnDeg;
    this.leastPx = leastPx;
  }

  override _renderStroke(ctx: CanvasRenderingContext2D): void {
    this.drawPart?.(ctx, this.turn);
    const mm = this.strokeWidth;
    this.strokeWidth = Math.max(mm, this.leastPx / (this.canvas?.getZoom() ?? 1));
    super._renderStroke(ctx);
    this.strokeWidth = mm;
  }
}
