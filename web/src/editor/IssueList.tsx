/** What `validate` found, mistakes first. A line leads to the thing it is about. */
import { useMemo } from "react";
import { allPlaces, type Place } from "../model/places";
import type { LayoutModel } from "../model/types";
import type { Issue } from "../model/validate";

interface Props {
  model: LayoutModel;
  issues: Issue[];
  /** null: it is about the plate or the cabinet */
  onShow: (place: Place | null) => void;
}

export default function IssueList({ model, issues, onShow }: Props) {
  const places = useMemo(() => new Map(allPlaces(model).map((p) => [p.id, p])), [model]);
  return (
    <>
      <h3 className="mt" id="validation">Validation</h3>
      {issues.length === 0 ? <p className="ok">No issues found.</p> : (
        <ul className="issues">
          {issues.map((i, n) => {
            const place = i.ref === "plate" ? null : places.get(i.ref ?? "");
            const text = <><code>{i.code}</code> {i.message}</>;
            return (
              <li key={n} className={i.level}>
                {place === undefined ? text : <button type="button" title="Show it" onClick={() => onShow(place)}>{text}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
