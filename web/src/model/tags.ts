/** Tags as text: the next one, all of a set, several in short, and the ones that are used twice. */
import type { Group, LayoutModel, Library } from "./types";
import { countDrawable } from "./resolve";

/** Step an auto-tag like "B101" by n (keeps the prefix and zero-pad width). */
export function stepTag(start: string, n: number): string {
  const m = start.match(/^(.*?)(\d+)$/);
  if (!m) return n === 0 ? start : `${start}${n}`;
  const [, prefix, digits] = m;
  const next = parseInt(digits, 10) + n;
  return `${prefix}${String(next).padStart(digits.length, "0")}`;
}

/** Every tag of a set: B101, B102 … Empty without tags. */
export const tagsOf = (g: Group): string[] =>
  g.tag_start ? Array.from({ length: g.count }, (_, i) => stepTag(g.tag_start!, i * g.tag_step)) : [];

/** Every tag on the panel. */
export const panelTags = (m: LayoutModel): string[] => [...m.elements.map((e) => e.tag), ...m.groups.filter(countDrawable).flatMap(tagsOf)];

/** The tags of a set as one text: "B101-B112". Empty without tags. */
export function setTags(g: Group): string {
  if (!g.tag_start) return "";
  return countDrawable(g) && g.count > 1 ? `${g.tag_start}-${stepTag(g.tag_start, (g.count - 1) * g.tag_step)}` : g.tag_start;
}

/** Minimum consecutive run collapsed to a "first-last" range (pairs stay listed). */
const MIN_RUN = 3;

/**
 * Collapse runs of consecutive tags (same prefix, numeric suffix +1 each) into
 * `first-last` — e.g. R101…R111 → "R101-R111", 1…16 → "1-16". Singletons and pairs
 * stay on their own. The tags must be sorted.
 */
export function collapseTags(tags: string[]): string[] {
  const p = tags.map((t) => {
    const m = t.match(/^(.*?)(\d+)$/);
    return { t, prefix: m ? m[1] : t, num: m ? parseInt(m[2], 10) : NaN };
  });
  const out: string[] = [];
  for (let i = 0; i < p.length; ) {
    let j = i;
    while (
      j + 1 < p.length && !Number.isNaN(p[j].num) &&
      p[j + 1].prefix === p[j].prefix && p[j + 1].num === p[j].num + 1
    ) j += 1;
    if (j - i + 1 >= MIN_RUN) out.push(`${p[i].t}-${p[j].t}`);
    else for (let k = i; k <= j; k += 1) out.push(p[k].t);
    i = j + 1;
  }
  return out;
}

/**
 * Tags that are on the plate and on the doors more than once, with the ids of what has them. Two strips B101-B112 are one
 * entry, not twelve. Only tags with letters and a number (RL1, B101): such a tag stands for one part.
 * A name (PE, SPD) and a terminal number alone (1-16, counted per strip) may repeat, and so may the
 * text of a label plate: it names the strip next to it.
 */
export function repeatedTags(model: LayoutModel, library: Library): { tags: string[]; ids: string[] }[] {
  const owners = new Map<string, string[]>();
  const add = (id: string, tag: string) => {
    const t = tag.trim();
    if (/\p{L}.*\d$/u.test(t)) owners.set(t, [...(owners.get(t) ?? []), id]);
  };
  for (const e of model.elements) {
    const item = library[e.lib_key];
    if (!(item?.source === "rect" && item.label_plate)) add(e.id, e.tag);
  }
  for (const g of model.groups) if (countDrawable(g)) for (const t of tagsOf(g)) add(g.id, t);
  for (const p of model.cabinet?.parts ?? []) add(p.id, p.tag);

  const byOwners = new Map<string, { tags: string[]; ids: string[] }>();
  for (const [tag, ids] of owners) {
    if (ids.length < 2) continue;
    const same = byOwners.get(ids.join());
    if (same) same.tags.push(tag);
    else byOwners.set(ids.join(), { tags: [tag], ids });
  }
  return [...byOwners.values()];
}
