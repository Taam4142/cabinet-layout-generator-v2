/**
 * What the mouse is on, in words: the tag and the part. With the whole plate on the screen a tag is one or two pixels
 * high, and the name of a part isn't on the drawing at all.
 */
import type { EntityKind } from "./edit";
import { rotatedFootprint, type Box } from "./geometry";
import { marks } from "./marks";
import { libItemSize } from "./resolve";
import { groupLayout } from "./sets";
import { stepTag } from "./tags";
import type { LayoutModel, Library } from "./types";

export interface Hint { tag: string; name: string; box: Box }

/** `x_mm`: where the mouse is. In a set it is the one piece there. null = nothing to say (ducts have their text). */
export function hintFor(model: LayoutModel, library: Library, kind: EntityKind, id: string, x_mm: number): Hint | null {
  const mark = marks(model, library).find((m) => m.id === id && m.whole);
  if (mark) return { tag: "", name: mark.texts.map((t) => t.text).join(" "), box: mark.box };
  if (kind === "element") {
    const e = model.elements.find((o) => o.id === id);
    if (!e) return null;
    const item = library[e.lib_key];
    return { tag: e.tag, name: item.name, box: { x: e.x_mm, y: e.y_mm, ...rotatedFootprint(libItemSize(item), e.rot_deg) } };
  }
  const g = kind === "group" ? model.groups.find((o) => o.id === id) : undefined;
  const pieces = (g && groupLayout(g, library)?.pieces) ?? [];
  const p = pieces.find((o) => x_mm <= o.x_mm + o.w) ?? pieces.at(-1);
  if (!g || !p) return null;
  return {
    tag: p.kind === "member" && g.tag_start ? stepTag(g.tag_start, p.index! * g.tag_step) : "",
    name: library[p.lib_key].name, box: { x: p.x_mm, y: p.y_mm, w: p.w, h: p.h },
  };
}
