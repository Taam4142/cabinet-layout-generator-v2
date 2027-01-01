/**
 * Fans and filters on the sides of the cabinet: how many there are, and of each one its side, its size and its height. The one that
 * somebody works on here is marked in the drawing, and the other way round.
 */
import { useEffect } from "react";
import { SIDES } from "../model/cabinetSides";
import { changeCover, COVER_KINDS, COVER_MM, coverRange, coversOf, deepCover, MOST_COVERS, moveCovers, neverFits, noMore, removeCovers, type CoverKind, type PlacedCover, type SideRoom } from "../model/covers";
import { coverDepth } from "../model/depth";
import { FAN_AIR_MM } from "../model/fanRoom";
import type { Cabinet, Cover, LayoutCabinet } from "../model/types";
import { Num, Row } from "./fields";

interface Props {
  cabinet: LayoutCabinet;
  /** What has to be known to find a place. null = the drawing of the cabinet is still on its way. */
  room: SideRoom | null;
  /** What is chosen in the drawing. */
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onCount: (kind: CoverKind, n: number) => void;
  /** These reach into a wire duct at the side of the panel. */
  inDuct: readonly string[];
  onMakeRoom: (id: string) => void;
  /** One Undo step. `again`: a held arrow key goes on, it is the same step. */
  onChange: (f: (c: LayoutCabinet) => LayoutCabinet, again?: boolean) => void;
}

const NAMES: Record<CoverKind, string> = { fan: "Fans", filter: "Filters" };
const INCHES = [4, 6] as const;
/** So many of them the maker has drawn (cabinetEntry.ts has the names). */
const drawnOf = ({ geometry: { drawn = [] } }: Cabinet, kind: CoverKind): number => drawn.find((p) => p.description === kind.toUpperCase())?.qty ?? 0;

export default function CoverForm({ cabinet, room, selected, onSelect, onCount, inDuct, onMakeRoom, onChange }: Props) {
  const { drawing } = cabinet, all = coversOf(cabinet), chosen = selected[0], none = neverFits(INCHES[0], drawing);
  useEffect(() => {
    const box = document.getElementById(`cover-${chosen}`);
    if (!box?.contains(document.activeElement)) box?.scrollIntoView({ block: "nearest" }); // chosen in the drawing. Here it must not move under the mouse
  }, [chosen]);
  return (
    <div className="cover-form">
      {COVER_KINDS.map((kind) => {
        const here = all.filter((o) => o.kind === kind), drawn = drawnOf(drawing, kind);
        return (
          <div key={kind}>
            <h3 className="mt">{NAMES[kind]}</h3>
            <Row label="How many">
              <span className="seg" role="group" aria-label={`How many ${NAMES[kind].toLowerCase()}`}>
                {Array.from({ length: MOST_COVERS + 1 }, (_, n) => (
                  <button key={n} type="button" aria-pressed={here.length === n} disabled={!room || (none && n > here.length)} onClick={() => { if (here.length !== n) onCount(kind, n); }}>{n || "None"}</button>
                ))}
              </span>
            </Row>
            {drawn > 0 && <p className="why">The maker's drawing has {drawn} already. {drawn === 1 ? "It doesn't" : "They don't"} have to be added here.</p>}
            {here.map((o) => <CoverBox key={o.id} cover={o} cabinet={drawing} room={room} chosen={o.id === chosen} onSelect={onSelect} onChange={onChange} hits={inDuct.includes(o.id)} onMakeRoom={onMakeRoom} />)}
          </div>
        );
      })}
      {none && <p className="muted small">{noMore(cabinet, "fan", room)}.</p>}
    </div>
  );
}

function CoverBox({ cover: o, cabinet, room, chosen, hits, onSelect, onMakeRoom, onChange }: Pick<Props, "room" | "onSelect" | "onMakeRoom" | "onChange"> & { cover: PlacedCover; cabinet: Cabinet; chosen: boolean; hits: boolean }) {
  const choose = (change: Partial<Cover>) => { if (room) onChange((c) => changeCover(c, o.id, change, room)); };
  const area = room?.areas[o.side], depth = o.mm ? coverDepth(o) : null;
  return (
    <div id={`cover-${o.id}`} className={`cover-box${chosen ? " chosen" : ""}`} role="group" aria-label={o.name} onFocus={() => { if (!chosen) onSelect([o.id]); }}>
      <div className="cover-name">
        <strong>{o.name}</strong>
        <button type="button" aria-label={`Delete ${o.name}`} title="Delete it" onClick={() => { onChange((c) => removeCovers(c, [o.id])); onSelect([]); }}>✕</button>
      </div>
      <Row label="Side">
        <select aria-label="Side" disabled={!room} value={SIDES.includes(o.side) ? o.side : ""} onChange={(e) => choose({ side: e.target.value as Cover["side"] })}>
          {!SIDES.includes(o.side) && <option value="">Unknown</option>}
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
      </Row>
      <Row label="Size">
        <select aria-label="Size" disabled={!room} value={o.mm ? o.inch : ""} onChange={(e) => choose({ inch: Number(e.target.value) as Cover["inch"] })}>
          {!o.mm && <option value="">Unknown</option>}
          {INCHES.map((inch) => <option key={inch} value={inch} disabled={neverFits(inch, cabinet)}>{inch} inch, {COVER_MM[inch]} mm{neverFits(inch, cabinet) && ": too large"}</option>)}
        </select>
      </Row>
      {!!o.mm && area && !coverRange(o.mm, area) && <p className="why missing">It is too large for this side: only {Math.floor(area.w)} × {Math.floor(area.h)} mm are free.</p>}
      <Num label="Middle, from the top (mm)" step={5} min={0} max={Math.floor(cabinet.geometry.body.height_mm)} value={o.y_mm} onChange={(y, again) => onChange((c) => moveCovers(c, [o.id], y - o.y_mm), again)} />
      {depth && <Num label="Inside the cabinet (mm)" title="How far it reaches in from the side" above={0} value={depth.mm} onChange={(v, again) => onChange((c) => deepCover(c, o.id, v), again)} />}
      {depth?.guess && <p className="why">{depth.mm} mm is the usual one, only an estimate.</p>}
      {hits && (
        <>
          <p className="why missing">It reaches into the wire duct beside it.</p>
          <button type="button" className="make-room" title={`Cuts the duct at the row ducts above and below. That piece stands ${FAN_AIR_MM} mm beside the ${o.kind} then`} onClick={() => onMakeRoom(o.id)}>Divide the duct and move it away</button>
        </>
      )}
    </div>
  );
}
