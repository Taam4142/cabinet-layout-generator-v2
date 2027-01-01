/** How deep a part is, in the windows where somebody adds or edits it. For the depth check in the tab "Cabinet" (model/depth.ts). */
import NumberInput from "./NumberInput";

/** null = nobody knows it: the field is empty. */
export default function DepthField({ value, onChange }: { value: number | null; onChange: (mm: number | null) => void }) {
  return (
    <>
      <label className="prow">
        <span className="plabel">Depth (mm)</span>
        <NumberInput step={1} min={0} placeholder="not known" value={value} onCommit={(v) => onChange(v > 0 ? v : null)} />
      </label>
      <p className="rail-note">
        How far it stands out from the plate, with its rail. On a door: how far behind it. The data sheet has it. With it the app sees if the
        part has room in the cabinet. 0 = not known.
      </p>
    </>
  );
}
