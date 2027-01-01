/** Name and size of a part without a drawing. It belongs to one place only, so people change it there. */
import { sizeUnconfirmed, withCustomSize, withSizeConfirmed } from "../model/confirm";
import type { LibItem, RectLibItem } from "../model/types";
import { Field, Num, Row } from "./fields";

/** Edit a part that only this layout has: one Undo step, or with `again` a part of the step before. */
export type EditPart = (libKey: string, f: (i: LibItem) => LibItem, again?: boolean) => void;

export default function CustomPartFields({ item, editPart }: { item: RectLibItem; editPart: EditPart }) {
  const edit = (f: (i: RectLibItem) => RectLibItem, again?: boolean) => editPart(item.lib_key, (i) => f(i as RectLibItem), again);
  const open = sizeUnconfirmed(item);
  return (
    <>
      <Field label="Part No" value={item.name} onChange={(v) => edit((i) => ({ ...i, name: v }))} />
      <Num label="Width (mm)" above={0} value={item.width_mm} onChange={(v, again) => edit((i) => withCustomSize(i, { width_mm: v }), again)} />
      <Num label="Height (mm)" above={0} value={item.height_mm} onChange={(v, again) => edit((i) => withCustomSize(i, { height_mm: v }), again)} />
      <Row label="Size confirmed">
        <input type="checkbox" aria-label="Size confirmed" checked={!open} onChange={(e) => edit((i) => withSizeConfirmed(i, e.target.checked))} />
      </Row>
      {open && <p className="rail-note">Drawn dashed: nobody confirmed {item.width_mm} × {item.height_mm} mm yet. Type both numbers, or tick the box if they are right.</p>}
    </>
  );
}
