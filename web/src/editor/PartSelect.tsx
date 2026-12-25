/**
 * A list of the library's parts to choose from. Label plates are not in it: each belongs to one stopper.
 * A chosen part that is missing from the library stays visible as such; without that the list
 * would show the first entry, as if nothing (or something else) was chosen.
 */
import { byName } from "../model/library";
import type { Library } from "../model/types";

interface Props {
  library: Library;
  /** a library key, "" = nothing chosen */
  value: string;
  /** what "nothing" is called */
  none: string;
  label: string;
  onChange: (libKey: string) => void;
}

export default function PartSelect({ library, value, none, label, onChange }: Props) {
  const parts = Object.values(library).filter((it) => !(it.source === "rect" && it.label_plate)).sort(byName);
  return (
    <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {value && !library[value] && <option value={value}>⚠ missing part</option>}
      {parts.map((it) => <option key={it.lib_key} value={it.lib_key}>{it.name || "(unnamed)"}</option>)}
    </select>
  );
}
