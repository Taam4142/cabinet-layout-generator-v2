/** A part that is used, but has a red box in its place. */
import { replacePart } from "../model/edit";
import { placesOf } from "../model/places";
import { drawable } from "../model/resolve";
import type { LayoutModel, Library } from "../model/types";
import { Row } from "./fields";
import PartSelect from "./PartSelect";
import type { SetModel } from "./PropertiesPanel";

/** The part can't be drawn: say why, and offer another one for all places that use it. */
export default function BadPart({ model, library, libKey, set }: { model: LayoutModel; library: Library; libKey: string; set: SetModel }) {
  const item = library[libKey];
  if (drawable(item)) return null;
  const n = placesOf(model, libKey).length;
  return (
    <>
      <p className="mistake">
        This part {item ? `is ${item.width_mm} × ${item.height_mm} mm` : "is missing from the library"}, so there is a red box
        in its place. Use another part instead, or delete it.
        {n > 1 && ` All ${n} places that use it get the other part.`}
      </p>
      <Row label="Use instead">
        <PartSelect library={library} value="" none="— choose a part —" label="Use instead" onChange={(k) => k && set(replacePart(model, libKey, k))} />
      </Row>
    </>
  );
}
