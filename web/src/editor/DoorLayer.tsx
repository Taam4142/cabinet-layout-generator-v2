/** The parts in one view, as on the sheet (render/doorDrawing.ts), and over them what people can take. */
import { useMemo } from "react";
import { isCover } from "../model/covers";
import type { Room } from "../model/depth";
import type { Library } from "../model/types";
import { boldAt, partPicture, type ScreenView } from "../render/cabinetScreen";
import type { DepthBox, DepthPicture } from "../render/depthDrawing";
import { inOrder, type DoorPiece } from "../render/doorDrawing";
import type { Doors } from "./useDoors";

export default function DoorLayer({ pieces, library, pxPerMm }: { pieces: readonly DoorPiece[]; library: Library; pxPerMm: number }) {
  const bold = boldAt(pxPerMm || 1), keys = [...new Set(pieces.flatMap((p) => p.lib_key ?? []))].join("\n");
  /** Those of the library are pictures, like the panel: they have drawings out of files in them. */
  const pictures = useMemo(() => new Map(keys.split("\n").filter(Boolean).map((key) => [key, partPicture(library, key, bold)])), [keys, library, bold]);
  /** Also when it is too small to be read: a name plate without its lines looks as if they were lost. */
  const words = (key: number, text: string, x: number, y: number, em: number, look: { fontWeight?: number; className?: string }) =>
    <text key={key} x={x} y={y} fontSize={em} textAnchor="middle" {...look}>{text}</text>;
  return (
    <>
      {inOrder(pieces).map((p, i) => {
        if (!("area" in p)) return words(i, p.text, p.x, p.y, p.em, p.bold ? { fontWeight: 700 } : {});
        const { x, y, w, h } = p.area, own = pictures.get(p.lib_key ?? "");
        return (
          <g key={i} className="piece">
            <rect className={p.red ? "ground red" : "ground"} x={x} y={y} width={w} height={h} />
            {p.lines && <path className="line" d={p.lines} />}
            {own && <image href={own.url} x={x + own.x} y={y + own.y} width={own.w} height={own.h} />}
            {p.red?.texts.map((t, k) => words(k, t.text, t.cx, t.cy + 0.36 * t.em, t.em, { className: "red" }))}
          </g>
        );
      })}
    </>
  );
}

/** The depth check: parts as simple boxes (render/depthDrawing.ts). */
export const DepthBoxes = ({ boxes }: { boxes: readonly DepthBox[] }) => boxes.map((b, i) => (
  <rect key={i} className={`depth ${b.room}${b.guess ? " guess" : ""}`} x={b.x} y={b.y} width={b.w} height={b.h}><title>{b.says}</title></rect>
));
/** …in the view of a side, with the plate and the air between the nearest ones. */
export function DepthLayer({ picture: { boxes, lines, plate }, pxPerMm }: { picture: DepthPicture; pxPerMm: number }) {
  const px = 1 / pxPerMm;
  return (
    <>
      {plate && <rect className="depth-plate" x={plate.x} y={plate.y} width={plate.w} height={plate.h} />}
      <DepthBoxes boxes={boxes} />
      {lines.map(({ y, x1, x2, text, room }, i) => (
        <g key={i} className={`depth-line ${room}`}>
          <path d={`M${x1} ${y}H${x2}M${x1} ${y - 5 * px}V${y + 5 * px}M${x2} ${y - 5 * px}V${y + 5 * px}`} />
          <text x={(x1 + x2) / 2} y={y - 7 * px} fontSize={12 * px} textAnchor="middle">{text}</text>
        </g>
      ))}
    </>
  );
}

/** So large is what people can take at least, in px. */
const GRIP = 22;

/** Frames around what is chosen or can't stay where it is, and the lines that hold what the mouse has. A frame is right on the edge of a part: its text is near. */
export function DoorGrips({ doors: { pieces, wrong, held }, view: { view, own }, pxPerMm, selected, rooms }: { doors: Doors; view: ScreenView; pxPerMm: number; selected: readonly string[]; rooms: ReadonlyMap<string, Room> | null }) {
  const guide = held?.on === view ? held : null;
  return (
    <>
      {pieces[view]?.map(({ id, area: { x, y, w, h }, behind }) => {
        const [dx, dy] = [w, h].map((size) => Math.max(0, GRIP / pxPerMm - size) / 2);
        return (
          <g key={`${id}${behind ? " behind" : ""}`} className={`part${isCover(id) ? " cover" : ""}${selected.includes(id) ? " selected" : ""}${wrong.has(id) || rooms?.get(id) === "hit" ? " over" : rooms?.get(id) === "tight" ? " tight" : ""}`}>
            <rect className="frame" x={x} y={y} width={w} height={h} />
            <rect className="take" data-part={id} x={x - dx} y={y - dy} width={w + 2 * dx} height={h + 2 * dy} />
          </g>
        );
      })}
      {guide?.x !== undefined && <path className="guide" d={`M${guide.x} 0V${own.h}`} />}
      {guide?.y !== undefined && <path className="guide" d={`M0 ${guide.y}H${own.w}`} />}
    </>
  );
}
