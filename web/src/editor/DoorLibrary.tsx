/** The left side of the tab "Cabinet": what people can put on its doors, or in it beside the panel. */
import { VIEW_NAME } from "../model/cabinet";
import { METER_SIZE } from "../model/cabinetSymbols";
import type { NewDoorPart } from "../model/doorParts";
import { HMIS } from "../model/hmi";
import type { Cabinet, Library } from "../model/types";
import PartSelect from "./PartSelect";
import { DOOR_PART } from "./useDoors";

const ON_A_DOOR: { name: string; title: string; what: NewDoorPart }[] = [
  { name: "HMI", title: `${HMIS[0].brand} ${HMIS[0].model}. Choose another one at the right side`, what: { kind: "hmi" } },
  { name: "Name plate", title: "200 × 40 mm, up to three lines", what: { kind: "plate" } },
  { name: "Pilot lamp 22 mm", title: "Pilot lamp", what: { kind: "lamp" } },
  { name: "Push button 22 mm", title: "Push button", what: { kind: "button" } },
  { name: "Selector switch 22 mm", title: "Selector switch", what: { kind: "selector" } },
  { name: `Meter ${METER_SIZE} × ${METER_SIZE} mm`, title: "Volt, ampere and others", what: { kind: "meter" } },
];

interface Props {
  library: Library;
  /** of this layout */
  cabinet: Cabinet;
  /** The part of the library that is chosen to be added, "" = none. */
  own: string;
  onOwn: (lib_key: string) => void;
  onAdd: (what: NewDoorPart) => void;
}

export default function DoorLibrary({ library, cabinet, own, onOwn, onAdd }: Props) {
  const chosen = library[own] ? own : ""; // it may have left the library since
  const button = (name: string, title: string, what: NewDoorPart, off = false) => (
    <button key={name} type="button" className="lib-item" title={title} disabled={off} draggable={!off}
      onDragStart={(e) => e.dataTransfer.setData(DOOR_PART, JSON.stringify(what))} onClick={() => onAdd(what)}>{name}</button>
  );
  return (
    <>
      <div className="band">
        <div className="band-name">On a door</div>
        {ON_A_DOOR.map(({ name, title, what }) => button(name, `${title}. Click or drag to add`, what))}
      </div>
      <p className="muted small">
        Click to add it, or drag it to its place.{" "}
        {cabinet.geometry.views.door2 && `A name plate goes on the front door, everything else on the inner door. Press ${VIEW_NAME.front} or ${VIEW_NAME.door2} above the drawing to choose the door yourself.`}
      </p>
      <div className="addset">
        <div className="band-name">Your own parts</div>
        <PartSelect library={library} value={chosen} none="— choose a part —" label="Part of the library" onChange={onOwn} />
        {button("Add this part", chosen ? "Click or drag to add" : "Choose a part first", { kind: "own", lib_key: chosen }, !chosen)}
        {button("+ Custom part", "A blank part you size and name yourself (for parts without a CAD file). Click or drag to add", { kind: "own" })}
        <p className="muted small">They can also go into the cabinet beside the panel: press {VIEW_NAME.inner} first, or drag them there.</p>
      </div>
    </>
  );
}
