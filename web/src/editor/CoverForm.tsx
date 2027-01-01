/**
 * Fans and filters on the sides of the cabinet: how many there are, and of each one its side, its size and its height. The one that
 * somebody works on here is marked in the drawing, and the other way round.
 */
import { useEffect } from "react";
import { SIDES } from "../model/cabinetSides";
import { changeCover, COVER_KINDS, COVER_MM, coverRange, coversOf, MOST_COVERS, moveCovers, noMore, removeCovers, type CoverKind, type PlacedCover, type SideRoom } from "../model/covers";
import type { Cover, LayoutCabinet } from "../model/types";
import { Num, Row } from "./fields";

interface Props {
  cabinet: LayoutCabinet;
  /** What has to be known to find a place. null = the drawing of the cabinet is still on its way. */
  room: SideRoom | null;
  /** What is chosen in the drawing. */
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onCount: (kind: CoverKind, n: number) => void;
  /** One Undo step. `again`: a held arrow key goes on, it is the same step. */
  onChange: (f: (c: LayoutCabinet) => LayoutCabinet, again?: boolean) => void;
}

const NAMES: Record<CoverKind, string> = { fan: "Fans", filter: "Filters" };
const INCHES = [4, 6] as const;

export default function CoverForm({ cabinet, room, selected, onSelect, onCount, onChange }: Props) {
  const all = coversOf(cabinet), chosen = selected[0], small = room && noMore({}, "fan", room); // why there can be none at all
  useEffect(() => { document.getElementById(`cover-${chosen}`)?.scrollIntoView({ block: "nearest" }); }, [chosen]);
  return (
    <div className="cover-form">
      {COVER_KINDS.map((kind) => {
        const here = all.filter((o) => o.kind === kind);
        return (
          <div key={kind}>
            <h3 className="mt">{NAMES[kind]}</h3>
            <Row label="How many">
              <span className="seg" role="group" aria-label={`How many ${NAMES[kind].toLowerCase()}`}>
                {Array.from({ length: MOST_COVERS + 1 }, (_, n) => (
                  <button key={n} type="button" aria-pressed={here.length === n} disabled={!room || (!!small && n > here.length)} onClick={() => { if (here.length !== n) onCount(kind, n); }}>{n || "None"}</button>
                ))}
              </span>
            </Row>
            {here.map((o) => (
              <CoverBox key={o.id} cover={o} room={room} high={cabinet.drawing.geometry.body.height_mm} chosen={o.id === chosen}
                onSelect={onSelect} onChange={onChange} />
            ))}
          </div>
        );
      })}
      {small && <p className="muted small">{small}.</p>}
    </div>
  );
}

function CoverBox({ cover: o, room, high, chosen, onSelect, onChange }: Pick<Props, "room" | "onSelect" | "onChange"> & { cover: PlacedCover; high: number; chosen: boolean }) {
  const choose = (change: Partial<Cover>) => { if (room) onChange((c) => changeCover(c, o.id, change, room)); };
  const fits = (inch: Cover["inch"]) => !room || !room.areas[o.side] || !!coverRange(COVER_MM[inch], room.areas[o.side]);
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
          {INCHES.map((inch) => <option key={inch} value={inch} disabled={!fits(inch)}>{inch} inch, {COVER_MM[inch]} mm{!fits(inch) && ": too large"}</option>)}
        </select>
      </Row>
      {!!o.mm && !fits(o.inch) && <p className="why missing">It is too large for this side: only {Math.floor(room!.areas[o.side].w)} × {Math.floor(room!.areas[o.side].h)} mm are free.</p>}
      <Num label="Middle, from the top (mm)" step={5} min={0} max={Math.floor(high)} value={o.y_mm} onChange={(y, again) => onChange((c) => moveCovers(c, [o.id], y - o.y_mm), again)} />
    </div>
  );
}
