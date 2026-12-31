/** The locks on the front door of a project's cabinet: as the maker drew them or a handle, and a master key lock. */
import { useState } from "react";
import { chooseLock, lockProblem, type LockChoice } from "../model/cabinetLocks";
import type { LayoutCabinet } from "../model/types";
import { picturesOf } from "../store/cabinetStore";
import type { SetModel } from "./PropertiesPanel";

/** `set` null = only to look at. */
export default function CabinetLocks({ cabinet: { drawing, lock, master_key }, set }: { cabinet: LayoutCabinet; set: SetModel | null }) {
  const [wish, setWish] = useState<LockChoice | null>(null); // it shows as chosen, while the drawing is on its way
  const [problem, setProblem] = useState<string | null>(null);

  /** Not every cabinet can have it. That is only in its drawing, which has to come from the server first. */
  async function choose(what: LockChoice, on: boolean) {
    setProblem(null);
    if (on) {
      setWish(what);
      const pictures = await picturesOf(drawing.id);
      setWish(null);
      const why = pictures ? lockProblem(what, drawing, pictures) : "The drawing of the cabinet didn't load. Check your internet connection and try again.";
      if (why) return setProblem(why);
    }
    // the same drawing = still the same project
    set?.((m) => (m.cabinet?.drawing === drawing ? { ...m, cabinet: chooseLock(m.cabinet, what, on) } : m));
  }

  const chosen = [lock && "a handle", master_key && "a master key lock"].filter(Boolean).join(" and ");
  if (!set) return chosen && <p className="muted small">With {chosen}.</p>;
  return (
    <>
      <label className="prow">
        <span className="plabel">Lock</span>
        <span className="pval">
          <select disabled={!!wish} value={wish === "lock" ? "handle" : lock ?? ""} onChange={(e) => void choose("lock", e.target.value === "handle")}>
            <option value="">As the maker drew it</option>
            <option value="handle">Handle</option>
          </select>
        </span>
      </label>
      <label className="prow">
        <span className="plabel">Master key lock</span>
        <span className="pval"><input type="checkbox" disabled={!!wish} checked={wish === "master_key" || !!master_key} onChange={(e) => void choose("master_key", e.target.checked)} /></span>
      </label>
      {wish && <p className="muted small">Looking at the drawing of the cabinet…</p>}
      {problem && <p className="refused" role="alert">{problem}</p>}
      {chosen && <p className="muted small">You see {lock && master_key ? "them" : "it"} on the page with the cabinet (PDF, PNG, SVG). The size is estimated.</p>}
    </>
  );
}
