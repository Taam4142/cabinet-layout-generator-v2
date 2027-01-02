/** Name and size of a part without a drawing. It belongs to one place only, so people change it there. */
import { sizeUnconfirmed, withCustomSize, withSizeConfirmed } from "../model/confirm";
import type { LibItem, RectLibItem } from "../model/types";
import { sitsOnRail } from "../model/rails";
import { Field, Num, Row } from "./fields";

/** Edit a part that only this layout has: one Undo step, or with `again` a part of the step before. */
export type EditPart = (libKey: string, f: (i: LibItem) => LibItem, again?: boolean) => void;

/** The tick box for one part on the plate. */
const OnRail = ({ item, onChange }: { item: LibItem; onChange: (off: boolean) => void }) => (
  <Row label="Not on a DIN rail">
    <input type="checkbox" aria-label="Not on a DIN rail" title="For what is screwed onto the plate, a receptacle for example. The rail of its row stops 10 mm before it" checked={!sitsOnRail(item)} onChange={(e) => onChange(e.target.checked)} />
  </Row>
);

/** `onOffRail`: somebody says if it sits on a DIN rail. Not there: it is on a door. */
export default function CustomPartFields({ item, editPart, onOffRail }: { item: RectLibItem; editPart: EditPart; onOffRail?: (off: boolean) => void }) {
  const edit = (f: (i: RectLibItem) => RectLibItem, again?: boolean) => editPart(item.lib_key, (i) => f(i as RectLibItem), again);
  const open = sizeUnconfirmed(item);
  return (
    <>
      <Field label="Part No" value={item.name} onChange={(v) => edit((i) => ({ ...i, name: v }))} />
      <Num label="Width (mm)" above={0} value={item.width_mm} onChange={(v, again) => edit((i) => withCustomSize(i, { width_mm: v }), again)} />
      <Num label="Height (mm)" above={0} value={item.height_mm} onChange={(v, again) => edit((i) => withCustomSize(i, { height_mm: v }), again)} />
      <Num label="Depth (mm)" title="From the plate to its front, with its rail. On a door: behind it. 0 = not known" min={0} value={item.depth_mm ?? null} onChange={(v, again) => edit((i) => ({ ...i, depth_mm: v || undefined }), again)} />
      {onOffRail && <OnRail item={item} onChange={onOffRail} />}
      <Row label="Size confirmed">
        <input type="checkbox" aria-label="Size confirmed" checked={!open} onChange={(e) => edit((i) => withSizeConfirmed(i, e.target.checked))} />
      </Row>
      {open && <p className="rail-note">Drawn dashed: nobody confirmed {item.width_mm} × {item.height_mm} mm yet. Type both numbers, or tick the box if they are right.</p>}
    </>
  );
}
