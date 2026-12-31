/**
 * The layout for whoever draws only the panel: the same one until something else than the options and the doors of its cabinet
 * changes. So 500 parts aren't drawn again because a lamp moved on a door.
 */
import { useState } from "react";
import type { LayoutModel } from "../model/types";

export function usePanel(model: LayoutModel): LayoutModel {
  const [last, setLast] = useState(model), keys = Object.keys({ ...last, ...model }) as (keyof LayoutModel)[];
  if (last.cabinet?.drawing === model.cabinet?.drawing && keys.every((k) => k === "cabinet" || last[k] === model[k])) return last;
  setLast(model);
  return model;
}
