/**
 * DIN rails on the plate (pure): under the parts of a row, flat or upright. They look as on the engineer's own drawings: 35 mm, with slots,
 * and the parts hide them. One rail for each row, from duct to duct: the first part of a row brings it, the last one takes it away.
 * People change its ends, because not everything sits on it.
 *
 * "Along" is the direction of the rail (x of a flat one, y of an upright one), "across" the other one.
 */
import { railAcross, railOffsetWithinFootprint } from "./align";
import { keepRails, uid, updateRail } from "./edit";
import { boxesOverlap, normDeg, rotatedFootprint, type Box } from "./geometry";
import { elementName, railName, setName } from "./places";
import { isUpright, lineOf, mm, RAIL_MM, railBox, railsIn, withEnds, type Span } from "./railShape";
import { drawable, ductDrawable, libItemSize, railDrawable } from "./resolve";
import { detectRows } from "./rows";
import { groupLayout } from "./sets";
import type { LayoutModel, LibItem, Library, Rail } from "./types";

/** The two lines inside are so far from its edges; its slots, and how far they are from each other. */
const INNER_MM = 5, SLOT = { long: 10, high: 5, each: 30 };
/** So much is free between its end and a duct, the edge of the plate, or a part that doesn't sit on it. */
const TO_DUCT_MM = 3, TO_EDGE_MM = 10, TO_PART_MM = 10;
/** Parts whose rail lines are so near to each other sit on the same rail. */
const SAME_LINE_MM = 30;
/** An end that is so near to where it belongs goes there. */
const SNAP_MM = 8;
/** Less than this nobody can see or cut. */
const LEAST_MM = 10, GAP_MM = 1;

const newRail = (upright: boolean, at: number, { from, to }: Span): Rail =>
  ({ id: uid("r"), x_mm: mm(upright ? at - RAIL_MM / 2 : from), y_mm: mm(upright ? from : at - RAIL_MM / 2), length_mm: mm(to - from), rot_deg: upright ? 90 : 0 });

/** Somebody has said whether a part sits on a rail, else its category does: a ground bar is screwed onto the plate. */
const GROUND_BAR = 5;
export const offByCategory = (band: number | undefined): boolean => band === GROUND_BAR;
export const sitsOnRail = (item: Pick<LibItem, "off_rail" | "band">): boolean => !(item.off_rail ?? offByCategory(item.band));

/* ------------------------- what stands where ------------------------- */

interface Standing extends Span {
  id: string;
  name: string;
  upright: boolean;
  /** Its own rail line, across. */
  at: number;
  box: Box;
  sits: boolean;
  /** How many parts it is. */
  count: number;
}

/** Parts and sets that are turned by 0, 90, 180 or 270°. Any other angle has no rail. */
function standing(model: LayoutModel, library: Library): Standing[] {
  const out: Standing[] = [], add = (s: Omit<Standing, "from" | "to">) => out.push({ ...s, from: s.upright ? s.box.y : s.box.x, to: s.upright ? s.box.y + s.box.h : s.box.x + s.box.w });
  for (const e of model.elements) {
    const item = library[e.lib_key];
    if (!drawable(item) || (item.source === "rect" && item.label_plate) || normDeg(e.rot_deg) % 90 !== 0) continue;
    const upright = isUpright(e.rot_deg), f = rotatedFootprint(libItemSize(item), e.rot_deg);
    add({
      id: e.id, name: elementName(e, item), upright, sits: sitsOnRail(item), count: 1, box: { x: e.x_mm, y: e.y_mm, w: f.w, h: f.h },
      at: upright ? e.x_mm + railAcross(item, e.rot_deg) : e.y_mm + railOffsetWithinFootprint(item, e.rot_deg),
    });
  }
  for (const g of model.groups) {
    const run = normDeg(g.rot_deg) % 90 === 0 ? groupLayout(g, library) : null;
    if (run) add({ id: g.id, name: setName(g), upright: run.railX !== null, sits: sitsOnRail(library[g.lib_key]), count: g.count, box: run.bbox, at: run.railX ?? run.railY });
  }
  return out;
}

/** Where a rail has room at this place: between the ducts that cross it, else up to the edge of the plate. */
function room({ plate, ducts }: LayoutModel, upright: boolean, at: number, middle: number): Span {
  let from = TO_EDGE_MM, to = (upright ? plate.height_mm : plate.width_mm) - TO_EDGE_MM;
  for (const d of ducts) {
    if (!ductDrawable(d) || isUpright(d.rot_deg) === upright) continue;
    const [across, along] = upright ? [d.x_mm, d.y_mm] : [d.y_mm, d.x_mm];
    if (across > at + RAIL_MM / 2 - 0.5 || across + d.length_mm < at - RAIL_MM / 2 + 0.5) continue;
    if (along + d.width_mm / 2 < middle) from = Math.max(from, along + d.width_mm + TO_DUCT_MM);
    else to = Math.min(to, along - TO_DUCT_MM);
  }
  return { from, to };
}

/** What a rail on this line has to stop for: parts that don't sit on it, parts that are turned the other way, and the rails of those. */
function inTheWay(model: LayoutModel, all: readonly Standing[], upright: boolean, at: number): Span[] {
  const low = at - RAIL_MM / 2, high = at + RAIL_MM / 2, across = ({ x, y, w, h }: Box): Span[] => {
    const [a, b, from, to] = upright ? [x, x + w, y, y + h] : [y, y + h, x, x + w];
    return a < high && b > low ? [{ from, to }] : [];
  };
  return [
    ...all.filter((s) => !s.sits || s.upright !== upright).flatMap((s) => across(s.box)),
    ...railsIn(model).filter((r) => isUpright(r.rot_deg) !== upright).flatMap((r) => across(railBox(r))),
  ];
}
/** Between these, beside the parts from `first` to `last`. */
const stopFor = (free: Span, off: readonly Span[], first: number, last: number): Span => ({
  from: Math.max(free.from, ...off.filter((o) => o.to <= first + GAP_MM).map((o) => o.to + TO_PART_MM)),
  to: Math.min(free.to, ...off.filter((o) => o.from >= last - GAP_MM).map((o) => o.from - TO_PART_MM)),
});
const firstOf = (on: readonly Span[]): number => Math.min(...on.map((s) => s.from));
const lastOf = (on: readonly Span[]): number => Math.max(...on.map((s) => s.to));

/** Parts on one line with nothing in between that doesn't sit on a rail, and where their rail goes. null: there is no room for one. */
interface Row { upright: boolean; at: number; on: Standing[]; span: Span | null }

function rowsOf(model: LayoutModel, library: Library): Row[] {
  const everything = standing(model, library), rows: { free: Span; on: Standing[] }[] = [];
  for (const s of everything.filter((o) => o.sits).sort((a, b) => a.at - b.at)) {
    const free = room(model, s.upright, s.at, (s.from + s.to) / 2);
    const row = rows.find((r) => r.on[0].upright === s.upright && s.at - r.on[0].at <= SAME_LINE_MM && Math.abs(r.free.from - free.from) < 1 && Math.abs(r.free.to - free.to) < 1);
    if (row) row.on.push(s); else rows.push({ free, on: [s] });
  }
  return rows.flatMap(({ free, on }) => {
    const { upright } = on[0], times = (at: number) => on.filter((s) => Math.abs(s.at - at) < 0.1).length;
    const at = on.reduce((best, s) => (times(s.at) > times(best) ? s.at : best), on[0].at), off = inTheWay(model, everything, upright, at); // the line that most of them share
    const groups: Standing[][] = [];
    for (const s of [...on].sort((a, b) => a.from - b.from)) {
      const group = groups[groups.length - 1];
      if (group && !off.some((o) => o.from >= lastOf(group) - GAP_MM && o.to <= s.from + GAP_MM)) group.push(s); else groups.push([s]);
    }
    return groups.map((group): Row => {
      const span = stopFor(free, off, firstOf(group), lastOf(group));
      return { upright, at, on: group, span: span.to - span.from >= LEAST_MM ? span : null };
    });
  });
}

const isOn = (s: Standing, r: Rail): boolean => {
  const line = lineOf(r);
  return s.sits && s.upright === isUpright(r.rot_deg) && Math.abs(s.at - line.at) <= SAME_LINE_MM && s.from < line.to && s.to > line.from;
};

/** Rows of parts without a rail. One single part that is turned doesn't make a row: people turn a part also to see it the other way round. */
const without = (model: LayoutModel, library: Library): Row[] => {
  const rails = railsIn(model);
  return rowsOf(model, library).filter(({ upright, on, span }) => span && (!upright || on.reduce((n, s) => n + s.count, 0) > 1) && !rails.some((r) => on.some((s) => isOn(s, r))));
};
export const rowsWithoutRail = (model: LayoutModel, library: Library): number => without(model, library).length;

/* ------------------------- adding, and what happens by itself ------------------------- */

const plus = (model: LayoutModel, more: Rail[]): LayoutModel => (more.length ? { ...model, rails: [...(model.rails ?? []), ...more] } : model);
/** A rail under every row that has none. The upright ones first: a flat one stops before them. */
export const addRails = (model: LayoutModel, library: Library): LayoutModel => [true, false].reduce(
  (m, upright) => plus(m, without(m, library).filter((r) => r.upright === upright).map((r) => newRail(upright, r.at, r.span!))), model);

/** One more rail: in the row of the part `near`, else in the next row that has none, else in an empty one, else in the middle. */
export function addRail(model: LayoutModel, library: Library, upright: boolean, near: string | null = null): { model: LayoutModel; id: string } {
  const rails = railsIn(model), rows = rowsOf(model, library).filter((r) => r.upright === upright && r.span && !rails.some((o) => r.on.some((s) => isOn(s, o))));
  const row = rows.find((r) => r.on.some((s) => s.id === near)) ?? rows[0];
  let rail: Rail;
  if (row) rail = newRail(upright, row.at, row.span!);
  else {
    const { width_mm: w, height_mm: h } = model.plate, empties = upright ? [] : detectRows(model).map((r) => (r.topY + r.bottomY) / 2);
    const used = (at: number) => rails.some((r) => isUpright(r.rot_deg) === upright && Math.abs(lineOf(r).at - at) < RAIL_MM);
    let at = upright ? w / 2 : empties.find((y) => !used(y)) ?? h / 2;
    for (let n = 0; n < 50 && used(at); n += 1) at += 2 * RAIL_MM; // not on top of the one before
    const span = room(model, upright, at, upright ? h / 2 : w / 2);
    rail = newRail(upright, at, span.to - span.from >= LEAST_MM ? span : { from: 0, to: upright ? h : w });
  }
  return { model: plus(model, [rail]), id: rail.id };
}

/**
 * Parts came, went, or stand somewhere else (`ids`): the first part of a flat row brings its rail, and a rail whose last part is gone goes, too. Rows that had
 * parts before stay as they are, also without a rail: an old layout changes only when somebody asks for it.
 */
export function railsGoAlong(before: LayoutModel, after: LayoutModel, library: Library, ids: readonly string[]): LayoutModel {
  const then = standing(before, library), now = standing(after, library), known = new Set(railsIn(before).map((r) => r.id));
  const left = (r: Rail) => { const were = then.filter((s) => isOn(s, r)); return known.has(r.id) && were.length > 0 && were.every((s) => ids.includes(s.id)) && !now.some((s) => isOn(s, r)); };
  const gone = railsIn(after).filter(left), model = gone.length ? keepRails(after, (r) => !gone.includes(r)) : after;
  const bare = without(model, library).filter((r) => !r.upright), isNew = (r: Row) => r.on.every((s) => ids.includes(s.id));
  // behind a receptacle in an old row without a rail is not an empty row
  return plus(model, bare.filter((r) => isNew(r) && !bare.some((o) => !isNew(o) && Math.abs(o.at - r.at) <= SAME_LINE_MM)).map((r) => newRail(false, r.at, r.span!)));
}

/**
 * Where its two ends go as long as nobody puts them somewhere else: from duct to duct, or up to what doesn't sit on it. `byRail`: another rail is
 * next to it there.
 */
function endsOf(model: LayoutModel, library: Library, r: Rail): Span & { byRail: { from: boolean; to: boolean } } {
  const upright = isUpright(r.rot_deg), { at, from, to } = lineOf(r), middle = (from + to) / 2, all = standing(model, library), on = all.filter((s) => isOn(s, r));
  const [first, last] = on.length ? [firstOf(on), lastOf(on)] : [middle, middle], ends = stopFor(room(model, upright, at, middle), inTheWay(model, all, upright, at), first, last);
  const byRail = { from: false, to: false };
  for (const o of railsIn(model)) {
    const line = lineOf(o);
    if (o.id === r.id || isUpright(o.rot_deg) !== upright || Math.abs(line.at - at) >= RAIL_MM) continue;
    if ((line.from + line.to) / 2 < middle) { if (line.to + TO_DUCT_MM > ends.from) { ends.from = line.to + TO_DUCT_MM; byRail.from = true; } }
    else if (line.from - TO_DUCT_MM < ends.to) { ends.to = line.from - TO_DUCT_MM; byRail.to = true; }
  }
  return { ...ends, byRail };
}

/**
 * Something on the plate changed, or what the library says about a part: an end of a rail that was where the app puts it is there again. Is a duct
 * moved, its end goes along; the same for a receptacle. An end that somebody put somewhere else stays.
 */
export function railsKeepEnds(before: LayoutModel, after: LayoutModel, library: Library, now: Library = library): LayoutModel {
  const same = library === now && (["ducts", "plate", "elements", "groups", "rails"] as const).every((k) => before[k] === after[k]);
  if (!after.rails?.length || same) return after;
  const old = new Map((before.rails ?? []).map((r) => [r.id, r])), near = (a: number, b: number) => Math.abs(a - b) < 1;
  const rails = after.rails.map((r) => {
    const was = old.get(r.id);
    if (!was || !railDrawable(was) || !railDrawable(r)) return r;
    const a = lineOf(was), b = lineOf(r), then = endsOf(before, library, was), to = endsOf(after, now, r);
    const end = (side: "from" | "to") => (near(a[side], b[side]) && near(a[side], then[side]) && !then.byRail[side] && !to.byRail[side] ? to[side] : b[side]);
    const span = { from: end("from"), to: end("to") };
    return span.to - span.from >= LEAST_MM && !(near(span.from, b.from) && near(span.to, b.to)) ? withEnds(r, span) : r;
  });
  return rails.every((r, i) => r === after.rails![i]) ? after : { ...after, rails };
}

/** Somebody said that a part sits on a rail, or that it doesn't. A rail that has no part any more goes. */
export function railsWithParts(model: LayoutModel, before: Library, now: Library): LayoutModel {
  if (!model.rails?.length) return model;
  const then = standing(model, before), on = standing(model, now), empty = railsIn(model).filter((r) => then.some((s) => isOn(s, r)) && !on.some((s) => isOn(s, r)));
  return railsKeepEnds(model, empty.length ? keepRails(model, (r) => !empty.includes(r)) : model, before, now);
}

/* ------------------------- changing its ends ------------------------- */

/** As the app puts it: from duct to duct, or up to what doesn't sit on it. If something like that stands in the middle, it becomes two rails. */
export function fitRail(model: LayoutModel, library: Library, id: string): LayoutModel {
  const r = railsIn(model).find((o) => o.id === id);
  if (!r) return model;
  const others = railsIn(model).filter((o) => o !== r), [first, ...more] = rowsOf(model, library).filter((o) => o.span && o.on.some((s) => isOn(s, r)) && !o.on.some((s) => others.some((x) => isOn(s, x))));
  if (first && more.length) return plus(updateRail(model, id, withEnds(r, first.span!)), more.map((o) => newRail(o.upright, lineOf(r).at, o.span!)));
  const { from, to } = lineOf(r), ends = endsOf(model, library, r);
  return ends.to - ends.from >= LEAST_MM && (Math.abs(ends.from - from) > 0.01 || Math.abs(ends.to - to) > 0.01) ? updateRail(model, id, withEnds(r, ends)) : model;
}

/** Somebody drags an end. With `snap`, an end that comes near to a duct stops 3 mm before it, and near to a part 10 mm before that. */
export function dragRailEnds(model: LayoutModel, library: Library, id: string, ends: Span, snap: boolean): LayoutModel {
  const r = railsIn(model).find((o) => o.id === id);
  if (!r) return model;
  const { at, from, to } = lineOf(r), upright = isUpright(r.rot_deg), free = room(model, upright, at, (from + to) / 2);
  const row = standing(model, library).filter((s) => s.upright === upright && Math.abs(s.at - at) <= SAME_LINE_MM);
  const toNearest = (v: number, places: number[]) => places.reduce((best, p) => (Math.abs(p - v) < Math.abs(best - v) ? p : best), Infinity), pull = (v: number, places: number[]) => {
    const p = toNearest(v, places);
    return snap && Math.abs(p - v) <= SNAP_MM ? p : v;
  };
  const a = Math.abs(ends.from - from) < 0.05 ? from : pull(ends.from, [free.from, ...row.map((s) => s.to + TO_PART_MM)]), b = Math.abs(ends.to - to) < 0.05 ? to : pull(ends.to, [free.to, ...row.map((s) => s.from - TO_PART_MM)]);
  return updateRail(model, id, withEnds(r, { from: a, to: Math.max(b, a + LEAST_MM) }));
}

/** Is something on it? Then it doesn't move alone. */
export const railHasParts = (model: LayoutModel, library: Library, r: Rail): boolean => standing(model, library).some((s) => isOn(s, r));

/* ------------------------- snapping a part to it ------------------------- */

/** A dragged part or set near a rail: the place where its rail line is on the middle of the rail. On an upright one it also closes up to the next part. */
export function snapToRail(model: LayoutModel, library: Library, id: string): { x: number; y: number; upright: boolean; at: number } | null {
  const all = standing(model, library), me = all.find((s) => s.id === id);
  if (!me) return null;
  const rail = railsIn(model).filter((r) => isOn({ ...me, sits: true }, r)).sort((a, b) => Math.abs(lineOf(a).at - me.at) - Math.abs(lineOf(b).at - me.at))[0];
  if (!rail) return null;
  const { at } = lineOf(rail), gap = model.defaults.gap_between_equipment_mm, by = mm(at - me.at);
  if (!me.upright) return { x: me.box.x, y: mm(me.box.y + by), upright: false, at };
  const long = me.to - me.from, places = [room(model, true, at, (me.from + me.to) / 2).from, ...all.filter((s) => s.id !== id && isOn(s, rail)).flatMap((s) => [s.to + gap, s.from - gap - long])];
  const near = places.reduce((best, p) => (Math.abs(p - me.from) < Math.abs(best - me.from) ? p : best), Infinity);
  return { x: mm(me.box.x + by), y: mm(Math.abs(near - me.from) <= SNAP_MM ? near : me.box.y), upright: true, at };
}

/* ------------------------- drawing ------------------------- */

/** The pieces of a line that nothing hides. Gaps of less than 1 mm between two parts are none. */
function visible(from: number, to: number, hidden: Span[]): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const h of hidden.sort((a, b) => a.from - b.from)) {
    if (h.from - at >= GAP_MM) out.push({ from: at, to: Math.min(h.from, to) });
    at = Math.max(at, h.to);
  }
  if (to - at >= GAP_MM) out.push({ from: at, to });
  return out.filter((s) => s.to > s.from);
}

/** What people see of each rail, as SVG path data in mm of the plate. The DXF gets the same lines: nothing hides them there. */
export function railLines(model: LayoutModel, library: Library): { id: string; path: string }[] {
  const rails = railsIn(model);
  if (!rails.length) return [];
  const boxes: Box[] = [
    ...model.elements.flatMap((e) => { const item = library[e.lib_key]; return drawable(item) ? [{ x: e.x_mm, y: e.y_mm, ...rotatedFootprint(libItemSize(item), e.rot_deg) }] : []; }),
    ...model.groups.flatMap((g) => (groupLayout(g, library)?.pieces ?? []).map((p) => ({ x: p.x_mm, y: p.y_mm, w: p.w, h: p.h }))),
  ];
  return rails.map((r) => {
    const up = isUpright(r.rot_deg), { from, to } = lineOf(r), top = up ? r.x_mm : r.y_mm, E = 0.01;
    const near = boxes.filter((b) => boxesOverlap(b, railBox(r))).map((b) => (up ? { a: b.y, b: b.y + b.h, low: b.x, high: b.x + b.w } : { a: b.x, b: b.x + b.w, low: b.y, high: b.y + b.h }));
    const at = (along: number, across: number) => (up ? `${mm(across)} ${mm(along)}` : `${mm(along)} ${mm(across)}`), out: string[] = [];
    for (const across of [0, INNER_MM, RAIL_MM - INNER_MM, RAIL_MM].map((v) => top + v)) {
      for (const s of visible(from, to, near.filter((b) => b.low < across + E && b.high > across - E).map((b) => ({ from: b.a, to: b.b })))) out.push(`M${at(s.from, across)} L${at(s.to, across)}`);
    }
    for (const end of [from, to]) {
      for (const s of visible(top, top + RAIL_MM, near.filter((b) => b.a < end + E && b.b > end - E).map((b) => ({ from: b.low, to: b.high })))) out.push(`M${at(end, s.from)} L${at(end, s.to)}`);
    }
    const q = SLOT.high / 2, half = SLOT.long / 2, s = half - q, y = top + RAIL_MM / 2, turn = up ? 0 : 1;
    for (let c = from + SLOT.each / 2, n = 0; c + half < to && n < 1000; c += SLOT.each, n += 1) {
      if (near.some((b) => b.a < c + half && b.b > c - half && b.low < y + q && b.high > y - q)) continue;
      out.push(`M${at(c - s, y - q)} L${at(c + s, y - q)} A${q} ${q} 0 0 ${turn} ${at(c + s, y + q)} L${at(c - s, y + q)} A${q} ${q} 0 0 ${turn} ${at(c - s, y - q)} Z`);
    }
    return { id: r.id, path: out.join(" ") };
  }).filter((l) => l.path);
}

/** What stands on an upright rail. */
export function onUprightRail(model: LayoutModel, library: Library): Set<string> {
  const rails = railsIn(model).filter((r) => isUpright(r.rot_deg));
  return new Set(rails.length ? standing(model, library).filter((s) => rails.some((r) => isOn(s, r))).map((s) => s.id) : []);
}

/** Parts on an upright rail, and sets that stand upright: above them is the next part, so their tags stand at the left. */
export function tagsBeside(model: LayoutModel, library: Library): Set<string> {
  return new Set([...model.groups.filter((g) => isUpright(g.rot_deg)).map((g) => g.id), ...onUprightRail(model, library)]);
}

/** Where the length of a rail stands on the screen: a line from end to end under its parts (at the right of an upright one). */
export function railLength(model: LayoutModel, library: Library, r: Rail): { text: string; em: number; upright: boolean; across: number; from: number; to: number } {
  const upright = isUpright(r.rot_deg), { at, from, to } = lineOf(r), box = railBox(r);
  const edge = Math.max(at + RAIL_MM / 2, ...standing(model, library).filter((s) => s.upright === upright && boxesOverlap(s.box, box)).map((s) => (upright ? s.box.x + s.box.w : s.box.y + s.box.h)));
  return { text: String(+r.length_mm.toFixed(1)), em: 14, upright, across: edge + 9, from, to };
}

/* ------------------------- mistakes ------------------------- */

export interface RailIssue { code: "RAIL_TOO_SHORT" | "RAIL_IN_THE_WAY" | "RAIL_UNDER_PART"; message: string; ref: string }

export function railIssues(model: LayoutModel, library: Library): RailIssue[] {
  const rails = railsIn(model), out: RailIssue[] = [];
  if (!rails.length) return out;
  const all = standing(model, library);
  rails.forEach((r, i) => {
    const { from, to } = lineOf(r), box = railBox(r);
    for (const s of all) {
      const alone = !rails.some((o) => o !== r && isOn(s, o));
      if (alone && isOn(s, r) && ((s.from < from - GAP_MM && s.to > from + GAP_MM) || (s.to > to + GAP_MM && s.from < to - GAP_MM))) out.push({ code: "RAIL_TOO_SHORT", ref: r.id, message: `${s.name} stands only partly on its DIN rail` });
    }
    for (const s of all) if (!s.sits && boxesOverlap(s.box, box)) out.push({ code: "RAIL_UNDER_PART", ref: r.id, message: `a DIN rail goes under ${s.name}, which doesn't sit on one. Select the rail and press "Fit"` });
    for (const d of model.ducts) {
      const up = isUpright(d.rot_deg);
      if (ductDrawable(d) && boxesOverlap(box, { x: d.x_mm, y: d.y_mm, w: up ? d.width_mm : d.length_mm, h: up ? d.length_mm : d.width_mm })) out.push({ code: "RAIL_IN_THE_WAY", ref: r.id, message: `${railName(r)} and the wire duct at X ${d.x_mm}, Y ${d.y_mm} are in each other's way` });
    }
    if (rails.slice(i + 1).some((o) => boxesOverlap(box, railBox(o)))) out.push({ code: "RAIL_IN_THE_WAY", ref: r.id, message: `${railName(r)} lies on another rail` });
  });
  return out;
}
