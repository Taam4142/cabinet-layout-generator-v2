/**
 * Part tags on PAPER (PDF, PNG). In the editor, the SVG and the DXF a tag is 3.5 mm of the cabinet and you
 * zoom in to read it. Paper can't zoom: on A3 that came out 0.4 mm high, terminal numbers 0.2 mm.
 *
 * So here a tag gets its size on the PAPER, about as on the engineer's as-built sheets: flat, or upright on a narrow
 * part. It stays in the free space above its part. A terminal strip shows its first and last number.
 *
 * Only paper differs, on purpose, and only here: without this file page.ts prints the tags of the editor again.
 */
import type { LayoutModel, Library } from "../model/types";
import { rotatedFootprint, type Box } from "../model/geometry";
import { drawable, ductDrawable, libItemSize } from "../model/resolve";
import { ductText } from "../model/places";
import { ARIAL_CAP_PER_EM as CAP } from "../model/sheet";
import { marks } from "../model/marks";
import { tagsBeside } from "../model/rails";
import { groupLayout } from "../model/sets";
import { stepTag, tagsOf } from "../model/tags";
import { esc } from "../model/xml";
import { LABEL_FONT_MM, TAG_GAP_MM, TERMINAL_BAND, VERTICAL_TEXT_DEG } from "./toSvg";

/** Height of the capitals in mm of paper (engineer, 2026-12-25: "just about 0.8 mm")… */
const TAG_MM = 0.8;
/** …and what is too small: then the tag may leave the free space above its part. */
const SMALL_MM = 0.5;
/** How far it may go over a duct then (mm of the plate). */
const OVER_DUCT_MM = 20;
/** Terminals up to this width count as a strip. Wider ones (a 40-pin block) are devices with a tag of their own. */
const STRIP_MAX_W_MM = 15;
/** Letter width and the air next to a flat tag, in em. Without air K01 K02 K03 reads as one long word. */
const CHAR_W = 0.62, AIR = 0.5;

/** `end`: the first or last number of a strip; `box` is then that half of the strip. `named`: the part has its name
 *  in the middle (custom parts). */
interface Tagged { text: string; key: string; box: Box; end?: "first" | "last"; named?: boolean }

/** Marks above and below a letter (Thai) take no width. */
const letters = (s: string): number => Math.max(1, s.replace(/\p{M}/gu, "").length);
const r3 = (n: number): number => +n.toFixed(3);

/** All tags as SVG, in mm of the plate. `scale` = mm on the paper for 1 mm of the plate. */
export function paperTags(model: LayoutModel, library: Library, scale: number): string {
  const grounds: string[] = [], texts: string[] = []; // the white grounds first, so that none covers a tag
  const em = (paperMm: number) => paperMm / CAP / scale;

  // ---- what is on the plate: the tags to draw, and what they must keep clear of ----
  const tagged: Tagged[] = [], upright: Tagged[] = [], beside = tagsBeside(model, library); // upright: on an upright rail, the tags stand at the left
  const solid: Box[] = marks(model, library).map((m) => m.box); // parts and texts: never covered
  const ducts: Box[] = [];

  for (const el of model.elements) {
    const item = library[el.lib_key];
    if (!drawable(item)) continue;
    const size = libItemSize(item), f = rotatedFootprint(size, el.rot_deg);
    const box = { x: el.x_mm, y: el.y_mm, w: f.w, h: f.h };
    if (item.source === "rect" && item.label_plate) {
      // the text of a marker plate stays inside it, along its long side
      const h = Math.min(em(TAG_MM), (0.92 * size.h) / (letters(el.tag) * CHAR_W), (0.75 * size.w) / CAP);
      if (el.tag) texts.push(text(el.tag, box.x + f.w / 2, box.y + f.h / 2, h, "middle", el.rot_deg + VERTICAL_TEXT_DEG, true));
      continue;
    }
    solid.push(box);
    if (el.tag) (beside.has(el.id) ? upright : tagged).push({ text: el.tag, key: el.lib_key, box, named: item.source === "rect" && item.custom });
  }
  for (const g of model.groups) {
    const tags = tagsOf(g);
    for (const p of groupLayout(g, library)?.pieces ?? []) {
      const box = { x: p.x_mm, y: p.y_mm, w: p.w, h: p.h };
      solid.push(box);
      if (p.kind === "member" && tags.length) (beside.has(g.id) ? upright : tagged).push({ text: tags[p.index!], key: g.lib_key, box });
    }
  }
  for (const d of model.ducts) {
    if (!ductDrawable(d)) continue;
    const flat = d.rot_deg % 180 === 0, w = flat ? d.length_mm : d.width_mm, h = flat ? d.width_mm : d.length_mm;
    ducts.push({ x: d.x_mm, y: d.y_mm, w, h });
    // its own text, in the middle
    const { text, em } = ductText(d), long = text.length * CHAR_W * em, high = CAP * em;
    const tw = flat ? long : high, th = flat ? high : long;
    solid.push({ x: d.x_mm + (w - tw) / 2, y: d.y_mm + (h - th) / 2, w: tw, h: th });
  }
  for (const l of model.labels) {
    const host = [...model.elements, ...model.groups].find((e) => e.id === l.anchor.split(":")[1]);
    if (!host) continue;
    const w = letters(l.text) * CHAR_W * LABEL_FONT_MM, a = (l.rot_deg * Math.PI) / 180;
    const corners = [[0, 0], [w, 0], [0, LABEL_FONT_MM], [w, LABEL_FONT_MM]];
    const xs = corners.map(([x, y]) => x * Math.cos(a) - y * Math.sin(a)), ys = corners.map(([x, y]) => x * Math.sin(a) + y * Math.cos(a));
    const x = Math.min(...xs), y = Math.min(...ys);
    solid.push({ x: host.x_mm + l.dx_mm + x, y: host.y_mm + l.dy_mm + y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
  }
  const all = [...solid, ...ducts];

  // ---- the same parts in a row look the same, also K9 and K10; only a much longer tag is on its own ----
  const rows = new Map<string, Tagged[]>();
  for (const t of strips(tagged, library)) {
    const row = [t.key, Math.round(t.box.y), r3(t.box.w), Math.round(roomAbove(t.box, all, 0))].join();
    rows.set(row, [...(rows.get(row) ?? []), t]);
  }
  for (const tags of rows.values()) {
    const short = Math.min(...tags.map((t) => letters(t.text))) + 1;
    place(tags.filter((t) => letters(t.text) <= short));
    for (const t of tags) if (letters(t.text) > short) place([t]);
  }
  for (const t of stacks(upright, library)) {
    const size = Math.min(em(TAG_MM), t.box.h / CAP), cap = CAP * size, long = letters(t.text) * CHAR_W * size, m = 0.12 * size, x = t.box.x - TAG_GAP_MM;
    const y = t.end === "first" ? t.box.y : t.end === "last" ? t.box.y + t.box.h - cap : t.box.y + (t.box.h - cap) / 2;
    grounds.push(`<rect x="${r3(x - long - m)}" y="${r3(y - m)}" width="${r3(long + 2 * m)}" height="${r3(cap + 2 * m)}" fill="#fff"/>`);
    texts.push(text(t.text, x, y + cap, size, "end"));
  }
  return [...grounds, ...texts].join("");

  function place(tags: Tagged[]): void {
    const n = Math.max(...tags.map((t) => letters(t.text)));
    const w = Math.min(...tags.map((t) => t.box.w)), h = Math.min(...tags.map((t) => t.box.h));
    const room = (things: Box[], top: number) => Math.min(...tags.map((t) => roomAbove(t.box, things, top)));
    const free = room(all, 0), over = Math.min(room(solid, -8 / scale), free + OVER_DUCT_MM);
    const gap = Math.min(TAG_GAP_MM, 0.2 * free);

    /** the largest letters for a space; upright only when that makes them clearly larger */
    const fit = (high: number) => {
      const flat = Math.min(em(TAG_MM), w / (n * CHAR_W + AIR), high / CAP);
      const upright = Math.min(em(TAG_MM), (0.7 * w) / CAP, high / (n * CHAR_W));
      return flat >= 0.8 * upright ? { size: flat, upright: false } : { size: upright, upright: true };
    };
    const ways = [
      { ...fit(free - gap - Math.min(1, gap)), gap, inside: false },
      // no room: over the edge of the duct or of the plate; and with a part right above, on the part itself
      { ...fit(over - TAG_GAP_MM - 1), gap: TAG_GAP_MM, inside: false },
      { ...fit(0.8 * h), gap: 0, inside: true },
    ];
    const way = ways.find((o) => o.size >= em(SMALL_MM)) ?? ways.reduce((a, b) => (b.size > a.size ? b : a));
    const { size, upright, inside } = way;

    for (const { text: s, box: b, end, named } of tags) {
      const cap = CAP * size, air = (AIR / 2) * size, long = letters(s) * CHAR_W * size;
      const wide = upright ? cap : long, high = upright ? long : cap;
      // the box around the letters
      const x = end === "first" ? b.x + air : end === "last" ? b.x + b.w - air - wide : b.x + (b.w - wide) / 2;
      const y = inside ? b.y + (b.h - high) * (named ? 0.95 : 0.5) : b.y - way.gap - high;
      if (inside || high + way.gap > free) {
        const m = 0.12 * size;
        grounds.push(`<rect x="${r3(x - m)}" y="${r3(y - m)}" width="${r3(wide + 2 * m)}" height="${r3(high + 2 * m)}" fill="#fff"/>`);
      }
      if (upright) texts.push(text(s, x + wide, y + high, size, "start", VERTICAL_TEXT_DEG));
      else if (end) texts.push(text(s, end === "first" ? x : x + wide, y + high, size, end === "first" ? "start" : "end"));
      else texts.push(text(s, x + wide / 2, y + high, size, "middle"));
    }
  }
}

/** Space above a box, up to the nearest of `things` or to `top`. */
function roomAbove(b: Box, things: Box[], top: number): number {
  let y = top;
  for (const t of things)
    if (t.x < b.x + b.w - 0.5 && t.x + t.w > b.x + 0.5 && t.y < b.y - 0.5) y = Math.max(y, Math.min(b.y, t.y + t.h));
  return b.y - y;
}

/**
 * Four or more terminals that touch and count 1, 2, 3, 4… become two tags, the first and the last: "1-12", as in the
 * parts list. Three show all of them: L1, L2, L3. On paper nobody sees whether they are a set or single terminals,
 * so both count.
 */
function strips(tags: Tagged[], library: Library): Tagged[] {
  const out: Tagged[] = [];
  let run: Tagged[] = [];
  const close = () => {
    const a = run[0], z = run[run.length - 1];
    if (run.length < 4) out.push(...run);
    else {
      const w = (z.box.x + z.box.w - a.box.x) / 2;
      out.push({ ...a, box: { ...a.box, w }, end: "first" }, { ...z, box: { ...z.box, x: a.box.x + w, w }, end: "last" });
    }
    run = [];
  };
  const row = (t: Tagged) => Math.round(t.box.y);
  for (const t of [...tags].sort((a, b) => a.key.localeCompare(b.key) || row(a) - row(b) || a.box.x - b.box.x)) {
    const last = run[run.length - 1];
    const next = last && t.key === last.key && row(t) === row(last) && library[t.key].band === TERMINAL_BAND
      && t.box.w <= STRIP_MAX_W_MM && t.box.x - (last.box.x + last.box.w) <= 1 && stepTag(last.text, 1) === t.text;
    if (!next) close();
    run.push(t);
  }
  close();
  return out;
}

/** The same for terminals that stand one below the other. */
function stacks(tags: Tagged[], library: Library): Tagged[] {
  const turned = ({ x, y, w, h }: Box): Box => ({ x: y, y: x, w: h, h: w });
  return strips(tags.map((t) => ({ ...t, box: turned(t.box) })), library).map((t) => ({ ...t, box: turned(t.box) }));
}

/** One text. `centred`: y is its middle, otherwise the line it stands on. */
function text(s: string, x: number, y: number, size: number, anchor: string, turn = 0, centred = false): string {
  const t = turn % 360 ? ` transform="rotate(${turn} ${r3(x)} ${r3(y)})"` : "";
  return `<text x="${r3(x)}" y="${r3(centred ? y + (CAP / 2) * size : y)}" font-size="${r3(size)}" text-anchor="${anchor}" data-layer="TEXT"${t}>${esc(s)}</text>`;
}
