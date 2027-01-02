/**
 * The cabinet in the parts list (pure): the cabinet itself, what is on its doors and sides, its options, and what the maker has drawn.
 * The app counts, and says only what it knows: a size, a colour, the brand of an operator panel. Who makes the lamps, for example,
 * somebody types in the list, and the project keeps it (`LayoutCabinet.bom`). Nobody typed it: a dash, never a guess.
 * The same for the wire ducts (stock.ts), which every layout has: their words are in `LayoutModel.bom_texts`.
 *
 * Many layouts have such lines already, typed by hand (`bom_extras`). `typedTwice` finds them, and a person decides.
 */
import type { BomRow } from "./bom";
import { lampFor } from "./cabinetSymbols";
import { doorUnconfirmed } from "./confirm";
import { coverModel, coversOf, type CoverKind } from "./covers";
import { KIND_NAME } from "./doorParts";
import { hmiOf } from "./hmi";
import { stockLines } from "./stock";
import { collapseTags, panelTags, stepTag } from "./tags";
import type { BomExtra, BomText, DoorPart, LayoutCabinet, LayoutModel } from "./types";

export type BomField = keyof BomText;
const TEXTS: readonly BomField[] = ["description", "manufacturer", "model"];
/** A part on a door has its tag in the drawing. Everything else gets a number here, and people can type another one. */
const ALL: readonly BomField[] = ["item_no", ...TEXTS];

/** What a line is about, to find the same thing in a line that somebody typed by hand. */
export type Kind = "cabinet" | CoverKind | "hmi" | "plate" | "lamp" | "meter" | "selector" | "button" | "handle" | "key" | "light" | "switch" | "duct" | "rail";

interface Line {
  /** Says what it is: whatever somebody typed for red lamps belongs to red lamps, also when there are none for a moment. */
  key: string;
  kind?: Kind;
  tags: string[];
  qty: number;
  description: string;
  manufacturer?: string;
  model?: string;
  fields: readonly BomField[];
  /** Nobody has confirmed the size in it. */
  confirm?: boolean;
}

/** The first number of what has no tag in the drawing, as the engineer's own lists and design have them. */
const NUMBER: Partial<Record<Kind, string>> = { cabinet: "CB1", fan: "FAN01", filter: "FIL01", light: "LED1", switch: "LS1" };
/** The names in the list of what the maker has drawn (cabinetEntry.ts). */
const DRAWN: Record<string, Kind> = { FAN: "fan", FILTER: "filter", LED: "light", "LIMIT SWITCH": "switch" };
const size = (...mm: number[]): string => `${mm.map((v) => +v.toFixed(1)).join(" × ")} MM`;

/** In this order they stand in the list. Parts of the library come behind them. */
const DOOR_KINDS = ["hmi", "plate", "lamp", "meter", "selector", "button"] as const;
type Counted = (typeof DOOR_KINDS)[number];
const isCounted = (kind: string): kind is Counted => (DOOR_KINDS as readonly string[]).includes(kind);

function doorLine(p: DoorPart, kind: Counted): Omit<Line, "tags" | "qty"> {
  const mm = size(p.width_mm, p.height_mm), colour = p.colour?.trim(), in22 = (name: string) => ({
    key: `${kind} ${colour ?? ""}`.trim(), kind, description: `${name}, 22 MM${colour ? `, ${colour.toUpperCase()}` : ""}`, fields: TEXTS,
  });
  switch (kind) {
    case "hmi": {
      const known = hmiOf(p.brand, p.model);
      return { key: `hmi ${p.brand ?? ""} ${p.model ?? ""} ${mm}`, kind, description: `HMI, ${known ? `${known.inch} INCH` : mm}`, manufacturer: p.brand, model: p.model, fields: ["description"], confirm: doorUnconfirmed(p) };
    }
    case "plate": return { key: `plate ${mm}`, kind, description: `NAME PLATE, ${mm}`, fields: TEXTS };
    case "meter": {
      const unit = p.unit?.trim(); // a power meter shows many, so it has none
      return { key: `meter ${mm} ${unit ?? ""}`.trim(), kind, description: unit ? `METER, ${mm}, ${unit}` : `DIGITAL POWER METER, ${mm}`, fields: TEXTS };
    }
    case "lamp": return in22("PILOT LAMP");
    case "selector": return in22("SELECTOR SWITCH");
    case "button": return in22("PUSH BUTTON");
  }
}

/** All that the app counts, but for the parts of the library. */
function linesOf(c: LayoutCabinet): Line[] {
  const { drawing } = c, out: Line[] = [], alike = (line: Omit<Line, "qty" | "tags">, tag = "", qty = 1) => {
    const same = out.find((l) => l.key === line.key);
    if (!same) { out.push({ ...line, qty, tags: tag.trim() ? [tag.trim()] : [] }); return; }
    same.qty += qty;
    same.confirm ||= line.confirm;
    if (tag.trim() && !same.tags.includes(tag.trim())) same.tags.push(tag.trim());
  };
  alike({ key: `cabinet ${drawing.brand} ${drawing.model}`, kind: "cabinet", description: `CABINET, ${size(drawing.width_mm, drawing.height_mm, drawing.depth_mm)}`, manufacturer: drawing.brand, model: drawing.model, fields: ALL });
  if (c.lock) alike({ key: "handle", kind: "handle", description: "DOOR HANDLE", fields: ALL });
  if (c.master_key) alike({ key: "master key lock", kind: "key", description: "MASTER KEY LOCK", fields: ALL });
  for (const o of coversOf(c)) alike({ key: `${o.kind} ${o.inch}`, kind: o.kind, description: `${o.kind.toUpperCase()} WITH COVER, ${o.inch} INCH`, model: coverModel(o), fields: ALL });
  for (const kind of DOOR_KINDS) for (const p of c.parts ?? []) if (p.kind === kind) alike(doorLine(p, kind), p.tag);
  if (c.lamp) {
    const lamp = lampFor(drawing.geometry.body.width_mm);
    alike({ key: `light ${lamp?.name ?? ""}`.trim(), kind: "light", description: lamp ? `LAMP ${lamp.name}, ${lamp.length} MM, ${lamp.watt} W` : "LED LAMP", fields: ALL });
  }
  if (c.limit_switch) alike({ key: "limit switch", kind: "switch", description: "LIMIT SWITCH", fields: ALL });
  for (const { description, qty } of drawing.geometry.drawn ?? []) {
    const name = description.trim();
    if (qty > 0) alike({ key: `drawn ${name}`, kind: DRAWN[name.toUpperCase()], description: name || "(unnamed)", fields: ALL }, "", qty);
  }
  return out;
}

/** The numbers go on from line to line: two fans of 6 inch and one that the maker has drawn are FAN01, FAN02 and FAN03. A tag that is
 *  in the drawing already is not used again. */
function numbered(lines: readonly Line[], inUse: readonly string[]): Line[] {
  const taken = new Set(inUse), next = (first: string): string => {
    let tag = first;
    while (taken.has(tag)) tag = stepTag(tag, 1);
    taken.add(tag);
    return tag;
  };
  return lines.map((l) => {
    const first = l.kind && NUMBER[l.kind];
    return first ? { ...l, tags: Array.from({ length: Math.min(Math.ceil(l.qty), 99) }, () => next(first)) } : l;
  });
}

/** The keys of these rows begin with it, so they never meet those of the parts. */
const WHERE = /^(cabinet|stock):/;
const keyOf = (row: Pick<BomRow, "key">): string => row.key.replace(WHERE, "");
interface CabinetRow extends BomRow { usual: BomText }

/** The texts of a line: what somebody typed, else what the app writes. */
function textsOf(usual: Required<BomText>, typed: BomText = {}, fields: readonly BomField[], tags: string[]): Pick<BomRow, "tags" | "description" | "manufacturer" | "model"> {
  const own = (f: BomField) => fields.includes(f) && typed[f]?.trim(), text = (f: BomField) => own(f) || usual[f];
  return { tags: own("item_no") ? [text("item_no")] : tags, description: text("description"), manufacturer: text("manufacturer"), model: text("model") };
}

/** What the shop buys by length, in the order of the list. Nobody can type a length there: the drawing has it. */
export const stockRows = (model: LayoutModel): BomRow[] => stockLines(model).map(({ key, kind, itemNo, description, cut }) => {
  const usual = { item_no: itemNo, description, manufacturer: "", model: "" };
  return { key: `stock:${key}`, ...textsOf(usual, model.bom_texts?.[key], ALL, [itemNo]), category: "Cut to length", band: null, qty: cut.units.length, confirm: false, group: "panel", fields: ALL, usual, kind };
});

/** The lines of the cabinet, in the order of the list. `part` makes the line of a part of the library: it has its texts there. */
export function cabinetRows(model: LayoutModel, part: (libKey: string) => BomRow): CabinetRow[] {
  const { cabinet } = model;
  if (!cabinet) return [];
  const all = cabinet.parts ?? [], lines = numbered(linesOf(cabinet), [...panelTags(model), ...all.map((p) => p.tag)]);
  const rows = lines.map(({ key, kind, tags, qty, fields, confirm = false, ...l }): CabinetRow => {
    const usual: Required<BomText> = { item_no: collapseTags(tags).join(", "), description: l.description, manufacturer: l.manufacturer ?? "", model: l.model ?? "" };
    return {
      key: `cabinet:${key}`, ...textsOf(usual, cabinet.bom?.[key], fields, tags),
      category: "Cabinet and doors", band: null, qty, confirm, group: "cabinet", fields, usual, kind,
    };
  });
  const own = new Map<string, CabinetRow>();
  for (const p of all) if (!isCounted(p.kind)) {
    const known = p.kind in KIND_NAME, key = `cabinet:${known ? `part ${p.lib_key ?? ""}` : `unknown ${p.kind}`}`, tag = p.tag.trim();
    const row = own.get(key) ?? { ...part(known ? p.lib_key ?? "" : ""), ...(!known && { description: "PART THAT THIS VERSION DOESN'T KNOW" }), key, group: "cabinet" as const, qty: 0, tags: [], usual: {} };
    own.set(key, { ...row, qty: row.qty + 1, tags: tag && !row.tags.includes(tag) ? [...row.tags, tag] : row.tags });
  }
  return [...rows, ...own.values()];
}

type Typed = Record<string, BomText>;
/** What somebody typed for lines like this one. */
const typedFor = (m: LayoutModel, row: Pick<BomRow, "group">): Typed => (row.group === "cabinet" ? m.cabinet?.bom : m.bom_texts) ?? {};

/** The same layout with a text that somebody typed for one of these lines. Empty, or as the app writes it: nothing of it is kept. */
export function typeInBom(m: LayoutModel, row: Pick<BomRow, "key" | "usual" | "group">, change: BomText): LayoutModel {
  const key = keyOf(row), { [key]: old, ...others } = typedFor(m, row);
  const texts = Object.entries({ ...old, ...change }).map(([f, t]) => [f, t.trim()]).filter(([f, t]) => t && t !== row.usual?.[f as BomField]);
  const all: Typed = { ...others, ...(texts.length && { [key]: Object.fromEntries(texts) }) }, some = Object.keys(all).length > 0;
  if (row.group !== "cabinet") {
    const { bom_texts: _, ...rest } = m;
    return some ? { ...rest, bom_texts: all } : rest;
  }
  if (!m.cabinet) return m;
  const { bom: _, ...cabinet } = m.cabinet;
  return { ...m, cabinet: some ? { ...cabinet, bom: all } : cabinet };
}

/* ------------------------- typed before, in other layouts ------------------------- */

export interface Offer { row: BomRow; words: BomText }

/** What somebody typed for the same lines in other layouts (`before`, the newest first). Only for lines where nobody has typed anything
 *  here, and never a number: that belongs to its own list. Nothing of it comes into the list by itself. */
export function offersFor(m: LayoutModel, rows: readonly BomRow[], before: readonly Typed[]): Offer[] {
  return rows.flatMap((row) => {
    const key = keyOf(row), fields = (row.fields ?? []).filter((f) => f !== "item_no");
    if (typedFor(m, row)[key]) return [];
    const wordsIn = (b: Typed) => Object.fromEntries(fields.map((f) => [f, b[key]?.[f]?.trim() ?? ""]).filter(([f, t]) => t && t !== row.usual?.[f as BomField]));
    const words = before.map(wordsIn).find((w) => Object.keys(w).length);
    return words ? [{ row, words }] : [];
  });
}
/** One Undo step for all of them. */
export const takeOffers = (m: LayoutModel, offers: readonly Offer[]): LayoutModel => offers.reduce((now, { row, words }) => typeInBom(now, row, words), m);

/* ------------------------- typed by hand, and counted now ------------------------- */

const WORDS: Record<Kind, RegExp> = {
  fan: /\bfans?(\b|\d)/i, filter: /\bfilters?\b/i, hmi: /\bhmi(\b|\d)|\btouch ?(screen|panel)|\boperator panel/i, plate: /\bname ?-?plates?\b/i,
  lamp: /\b(pilot|signal|indicat\w+) (lamp|light)s?\b/i, meter: /(^|[^\d\s])\s*\bmeter\b/i, selector: /\bselector/i, button: /\bpush ?-?buttons?\b/i,
  handle: /\bhandles?\b/i, key: /\bmaster ?-?key|\bkey ?-?lock/i, light: /\b(lamps?|lights?|flu?ou?rescent|led t\d)\b/i, switch: /\b(limit|micro|door) ?-?switch/i,
  cabinet: /\b(cabinets?|enclosures?)\b/i, duct: /\b(ducts?|trunkings?|wire ?-?ways?)\b|วายดักท์|รางวาย/i, rail: /\bdin ?-?rails?\b|ราง ?(din|ดิน)/i,
};
/** What sits on a rail has its name in the text, too: "DIN RAIL TERMINAL BLOCK", "END STOPPER FOR DIN RAIL". */
const ON_A_RAIL = /\b(terminals?|blocks?|fuses?|holders?|stop(pers?)?|ends?|clamps?|labels?|markers?|connectors?|relays?|sockets?|supply|supplies|breakers?|mount(ed|ing)?|brackets?|adapt[eo]rs?|for|type)\b/i;
const KINDS = Object.keys(WORDS) as Kind[];

/** What a typed line is about. "CABINET LAMP" is a lamp and "PILOT LAMP" is not the lamp inside, so those two only count alone. */
function kindsIn(text: string): Kind[] {
  const found = KINDS.filter((k) => WORDS[k].test(text)).filter((k, _, all) => (k !== "light" || !all.includes("lamp")) && (k !== "rail" || !ON_A_RAIL.test(text)));
  return found.length > 1 ? found.filter((k) => k !== "cabinet") : found;
}
/** "40 x 60" and "40 × 60" are the same size as "40X60". */
const wordsOf = (text: string): string[] => text.toUpperCase().replace(/(\d)\s*[X×*]\s*(?=\d)/g, "$1X").split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
const plain = (text: string): string => wordsOf(text).join(" ");

export interface Twice { extra: BomExtra; row: BomRow }

/** Lines that somebody typed by hand and that look like one that the app counts, with that one. Only a hint: nothing goes away by itself.
 *  The same number, the same model, or words that mean the same thing. */
export function typedTwice({ bom_extras = [] }: LayoutModel, rows: readonly BomRow[]): Twice[] {
  const counted = rows.filter((r) => r.group === "cabinet" || r.kind);
  return bom_extras.filter((x) => !x.keep && x.qty > 0).flatMap((extra) => {
    const text = `${extra.item_no} ${extra.description}`, kinds = kindsIn(text), words = wordsOf(`${text} ${extra.model}`), model = plain(extra.model), numbers = extra.item_no.split(",").map((t) => t.trim()).filter(Boolean);
    const sure = (r: BomRow) => (!!model && model === plain(r.model)) || numbers.some((n) => /\p{L}/u.test(n) && r.tags.includes(n)) || plain(extra.description) === plain(r.description);
    const alike = (r: BomRow) => (sure(r) ? 100 : 0) + wordsOf(`${r.description} ${r.model}`).filter((w) => words.includes(w)).length;
    const [best] = counted.filter((r) => sure(r) || (r.kind && kinds.includes(r.kind))).sort((a, b) => alike(b) - alike(a));
    return best ? [{ extra, row: best }] : [];
  });
}

const withExtras = ({ bom_extras: _, ...m }: LayoutModel, extras: BomExtra[]): LayoutModel => (extras.length ? { ...m, bom_extras: extras } : m);
/** Somebody looked at it: it is another thing, both lines are right. */
export const keepBoth = (m: LayoutModel, id: string): LayoutModel => withExtras(m, (m.bom_extras ?? []).map((x) => (x.id === id ? { ...x, keep: true } : x)));
/** The typed line goes. */
export const dropTyped = (m: LayoutModel, id: string): LayoutModel => withExtras(m, (m.bom_extras ?? []).filter((x) => x.id !== id));
/** The typed line goes, and its words stand in the line that the app counts. */
export function takeWords(m: LayoutModel, { extra, row }: Twice): LayoutModel {
  const words = Object.fromEntries((row.fields ?? []).filter((f) => extra[f].trim()).map((f) => [f, extra[f]]));
  return dropTyped(typeInBom(m, row, words), extra.id);
}
