/**
 * Is there room between the doors and the plate? The answer in words, where the plate is, and which parts nobody has measured yet. The
 * side views show the same as boxes (model/depth.ts).
 */
import type { Inside } from "../model/cabinetDepth";
import { AIR_MM, inMm, namesOf, roomOf, type DepthCheck } from "../model/depth";
import type { LayoutCabinet, Library } from "../model/types";
import { Num, Row } from "./fields";

interface Props {
  cabinet: LayoutCabinet;
  library: Library;
  /** null = the drawing of the cabinet is still on its way. */
  depth: { check: DepthCheck & { unknown: string[] }; inside: Inside; found: Inside } | null;
  /** Do the side views show it? */
  shown: boolean;
  onShown: (shown: boolean) => void;
  /** One Undo step. `again`: a held arrow key goes on, it is the same step. */
  onChange: (f: (c: LayoutCabinet) => LayoutCabinet, again?: boolean) => void;
  /** Open this part of the library. */
  onEditPart: (libKey: string) => void;
}

const SAYS = { free: "Enough room", tight: "Little room", hit: "In each other's way", unknown: "Not checked" } as const;

export default function DepthForm({ cabinet, library, depth, shown, onShown, onChange, onEditPart }: Props) {
  if (!depth) return <><h3 className="mt">Depth</h3><p className="muted small">The drawing of the cabinet is still on its way.</p></>;
  const { check: { closest, hind, unknown }, inside, found } = depth, room = closest && roomOf(closest), two = closest && namesOf(closest, hind);
  const second = !!cabinet.drawing.geometry.views.door2;
  const from = (typed: number | undefined, seen: number | null) => (typed !== undefined ? "You typed it for this project." : seen !== null ? "The app found it in the side view." : "");
  return (
    <div className="depth-form">
      <h3 className="mt">Depth</h3>
      <Row label="Show it in the side views"><input type="checkbox" aria-label="Show it in the side views" checked={shown} onChange={(e) => onShown(e.target.checked)} /></Row>
      {shown && (
        <p className="depth-key">
          <span><i className="free" />{AIR_MM} mm or more</span><span><i className="tight" />less than {AIR_MM}</span><span><i className="hit" />overlap</span>
          {[...depth.check.rooms.values()].includes("unknown") && <span><i className="unknown" />not checked</span>}
        </p>
      )}
      {room && two && closest && (
        <p className="depth-says" role="status"><i className={room} /><span>
          <strong>{SAYS[room]}{room === "free" && unknown.length > 0 && " so far"}.</strong> {room === "hit" ? `${inMm(closest.mm)} too deep: ` : `The nearest two are ${inMm(closest.mm)} apart: `}{two.join(" and ")}.
        </span></p>
      )}
      <Num label="Front to plate (mm)" title="From the outside of the cabinet to the front of the mounting plate" above={0} max={cabinet.drawing.geometry.body.depth_mm} value={inside.plate}
        onChange={(v, again) => onChange((c) => ({ ...c, plate_at_mm: v }), again)} />
      {inside.plate === null
        ? <p className="missing">The drawing of this cabinet doesn't show the plate from the side. Type how far it is behind the front, else the app can't check it.</p>
        : <p className="muted">{from(cabinet.plate_at_mm, found.plate)}</p>}
      {second && (
        <>
          <Num label="Front to inner door (mm)" above={0} max={cabinet.drawing.geometry.body.depth_mm} value={inside.door2} onChange={(v, again) => onChange((c) => ({ ...c, door2_at_mm: v }), again)} />
          {inside.door2 === null && <p className="missing">The app didn't find the inner door in the side view. Type how far it is behind the front.</p>}
        </>
      )}
      {unknown.length > 0 && (
        <p>
          <strong>Not checked, nobody knows their depth yet:</strong>{" "}
          {unknown.map((key, i) => <span key={key}>{i > 0 && ", "}<button type="button" className="link" title="Type its depth. A shared part is for everyone, so only an admin can do that" onClick={() => onEditPart(key)}>{library[key]?.name || "a part without a name"}</button></span>)}
        </p>
      )}
    </div>
  );
}
