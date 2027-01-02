/** Does a part sit on a DIN rail? In the windows where somebody adds or edits it. The rail of its row stops before it if not (model/rails.ts). */
import { offByCategory } from "../model/rails";

/** `value` null: nobody said it, so its category does. A tick that says the same as the category is kept as null. */
export default function OffRailField({ value, band, onChange }: { value: boolean | null; band: number; onChange: (off: boolean | null) => void }) {
  return (
    <>
      <label className="prow">
        <span className="plabel">Doesn't sit on a DIN rail</span>
        <input type="checkbox" checked={value ?? offByCategory(band)} onChange={(e) => onChange(e.target.checked === offByCategory(band) ? null : e.target.checked)} />
      </label>
      <p className="rail-note">For what is screwed onto the plate: a receptacle, a modem, a ground bar. The rail of its row stops 10 mm before it.</p>
    </>
  );
}
