/** The spec lines in the drawing of the cabinet, under its views at the right. People press them, and the boxes to type in are at the right side. */
import { THAI_FONT } from "../model/sheet";
import { hasThai, SPEC_LINES } from "../model/specLines";
import type { Arrangement } from "../render/cabinetScreen";

interface Props {
  spec: NonNullable<Arrangement["spec"]>;
  pxPerMm: number;
  /** px per mm where all of the drawing is in sight. */
  scale: number;
  canEdit: boolean;
  selected: boolean;
}

/** The frame is so far around them, px. */
const AIR = 8;

export default function SpecLayer({ spec: { block: { w, h, texts }, at }, pxPerMm, scale, canEdit, selected }: Props) {
  const frame = { x: -AIR, y: -AIR, width: w + 2 * AIR, height: h + 2 * AIR }, font = hasThai([texts.map((t) => t.text)]) ? THAI_FONT : undefined;
  return (
    // like the titles: they shrink with a drawing that is smaller than the window, and stay as large when somebody zooms in
    <g className={`spec part${selected ? " selected" : ""}${texts.length ? "" : " empty"}`} transform={`translate(${at.x * pxPerMm} ${at.y * pxPerMm}) scale(${Math.min(1, pxPerMm / scale)})`}>
      <rect className="frame" {...frame} />
      {texts.map((t, i) => <text key={i} x={t.x} y={t.y} fontSize={t.em} fontFamily={font}>{t.text}</text>)}
      {!texts.length && (
        <>
          <text className="add" x={w / 2} y={h / 2 - 2} fontSize={13} textAnchor="middle">{selected ? "Type them in the boxes" : "+ Add spec lines"}</text>
          <text className="off" x={w / 2} y={h / 2 + 15} fontSize={11} textAnchor="middle">Not printed: empty</text>
        </>
      )}
      {/* a press leaves the cursor in the box where somebody types. After a tap on a phone the boxes are at this place: no late click may reach them */}
      {canEdit && <rect className="take" data-part={SPEC_LINES} {...frame} onMouseDown={(e) => e.preventDefault()} onTouchEnd={(e) => e.preventDefault()}><title>Press it, then type in the boxes</title></rect>}
    </g>
  );
}
