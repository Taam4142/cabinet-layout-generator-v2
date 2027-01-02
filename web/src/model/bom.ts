/**
 * BOM (Bill of Materials) — a deterministic parts count from the layout model,
 * shaped to the shop-drawing BOM: ITEM NO. (the equipment tags) · DESCRIPTION ·
 * MANUFACTURER · MODEL · QTY.
 *
 * Pure + testable (CLAUDE.md §5): no Fabric/DOM. It counts exactly what is placed
 * and surfaces only human-entered part data — it never invents a part, a quantity,
 * or a manufacturer/model (CLAUDE.md §0). Unentered fields render as "-".
 *
 * Rules:
 *  - Each placed element counts 1; a set (group) of N counts N (its auto-tags
 *    B101..B1NN are expanded into the tag list).
 *  - Parts aggregate by library identity; every contributing element's `tag` is
 *    collected into ITEM NO. (e.g. "FAN01, FAN02").
 *  - Label plates are minted per-instance, so they collapse into ONE "Label for
 *    stopper" line (qty = number placed).
 *  - `confirm` (an unconfirmed size estimate) is flagged per row.
 *  - A part that is missing from the library is counted too, as a row that says so, at the
 *    top. It used to be left out, so the list was short without a word.
 *  - The wire ducts stand behind the parts of the panel: one line for each size, with how many the shop has
 *    to buy (stock.ts). Their lengths are not in the rows: nobody wants them on paper.
 *  - A layout with a cabinet has that first, with all that is on its doors and sides
 *    (cabinetBom.ts). "Panel only" is the layout without it: `withCabinet(model, null)`.
 */
import type { BomText, LayoutModel, Library, LibItem } from "./types";
import { cabinetRows, stockRows, type BomField, type Kind } from "./cabinetBom";
import { BANDS } from "./library";
import { collapseTags, tagsOf } from "./tags";
import { xlsxFiles, type Column } from "./xlsx";
import { sizeUnconfirmed } from "./confirm";

export interface BomRow {
  /** Aggregation identity: a part's `lib_key`, or `__label__` for all label plates. */
  key: string;
  /** Equipment tags of every instance (the ITEM NO. column), sorted + de-duped. */
  tags: string[];
  /** Long spec line (item.description, else the short name). */
  description: string;
  manufacturer: string; // "" when not entered (renders as "-")
  model: string; // ""
  /** Category label (a BANDS name), "Labels", or "Uncategorized". */
  category: string;
  band: number | null;
  qty: number;
  /** True if any contributing item's size is an unconfirmed estimate. */
  confirm: boolean;
  /** True if the part is missing from the library: only its tags and quantity are known. */
  missing?: boolean;
  /** Counted at the cabinet, counted on the panel, or typed by hand. In this order they stand in the list. */
  group: "cabinet" | "panel" | "typed";
  /** What people can type in this row: its texts are nowhere else. */
  fields?: readonly BomField[];
  /** What the app writes there as long as nobody typed anything. */
  usual?: BomText;
  /** What it is about, to find the same thing in a line that somebody typed by hand. */
  kind?: Kind;
}

export interface Bom {
  rows: BomRow[]; // of each group; on the panel: missing parts, then by band (uncategorised last) and description
  totalParts: number; // Σ qty
}

const LABEL_KEY = "__label__";
export const MISSING_TEXT = "PART MISSING FROM THE LIBRARY";

function isLabelPlate(item: LibItem): boolean {
  return item.source === "rect" && item.label_plate === true;
}

const bandName = (band: number | null | undefined): string | null =>
  BANDS.find((b) => b.band === band)?.name ?? null;

/** The row of a part of the library. Nothing is counted yet. */
function partRow(libKey: string, library: Library): BomRow {
  const item: LibItem | undefined = library[libKey], label = !!item && isLabelPlate(item), band = label ? null : item?.band ?? null;
  return {
    key: label ? LABEL_KEY : libKey,
    tags: [],
    description: !item ? MISSING_TEXT : label ? "Label for stopper" : item.description || item.name || "(unnamed)",
    manufacturer: label ? "" : item?.manufacturer ?? "",
    model: label ? "" : item?.model ?? "",
    category: label ? "Labels" : bandName(band) ?? "Uncategorized",
    band,
    qty: 0,
    confirm: sizeUnconfirmed(item),
    missing: !item,
    group: "panel",
  };
}

/** Aggregate the placed parts (elements + set members) into a Bill of Materials. */
export function buildBom(model: LayoutModel, library: Library): Bom {
  const byKey = new Map<string, BomRow>();

  const tally = (libKey: string, qty: number, tags: string[]): void => {
    if (qty <= 0) return;
    const one = partRow(libKey, library), row = byKey.get(one.key) ?? one;
    byKey.set(one.key, row);
    row.qty += qty;
    row.confirm = row.confirm || one.confirm;
    for (const t of tags) if (t && t.trim() && !row.tags.includes(t)) row.tags.push(t);
  };

  for (const e of model.elements) tally(e.lib_key, 1, [e.tag]);
  for (const g of model.groups) {
    tally(g.lib_key, g.count, tagsOf(g));
    // caps (end covers etc.) count as their own untagged parts, 1 per side
    if (g.cap_start_key) tally(g.cap_start_key, 1, []);
    if (g.cap_end_key) tally(g.cap_end_key, 1, []);
  }

  const cabinet = cabinetRows(model, (libKey) => partRow(libKey, library));
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  for (const row of [...cabinet, ...byKey.values()]) row.tags.sort((a, b) => collator.compare(a, b));

  const deviceRows = [...byKey.values()].sort((a, b) => {
    if (a.missing !== b.missing) return a.missing ? -1 : 1;
    const ba = a.band ?? Number.MAX_SAFE_INTEGER;
    const bb = b.band ?? Number.MAX_SAFE_INTEGER;
    if (ba !== bb) return ba - bb;
    return a.description.localeCompare(b.description);
  });

  // manual BOM-only lines (outlets, cables…) follow the counted rows,
  // in the order the engineer entered them (not re-sorted).
  const extras: BomRow[] = (model.bom_extras ?? [])
    .filter((x) => x.item_no.trim() || x.description.trim() || x.qty > 0)
    .map((x) => ({
      key: `extra_${x.id}`,
      tags: x.item_no.trim() ? [x.item_no.trim()] : [],
      description: x.description.trim() || "(unnamed)",
      manufacturer: x.manufacturer,
      model: x.model,
      category: "BOM-only (not on plate)",
      band: null,
      qty: x.qty,
      confirm: false,
      group: "typed",
    }));

  const rows = [...cabinet, ...deviceRows, ...stockRows(model), ...extras];
  return { rows, totalParts: rows.reduce((s, r) => s + r.qty, 0) };
}

/** The ITEM NO. cell: the tags (consecutive runs collapsed), or "-" when none. */
export function itemNo(row: BomRow): string {
  return row.tags.length ? collapseTags(row.tags).join(", ") : "-";
}

const dash = (s: string) => (s && s.trim() ? s : "-");

const COLUMNS: Column[] = [
  { head: "Item No", width: 20 }, { head: "Description", width: 60 }, { head: "Manufacturer", width: 18 },
  { head: "Model", width: 26 }, { head: "Qty", width: 6 },
];

const table = (bom: Bom): (string | number)[][] =>
  bom.rows.map((r) => [itemNo(r), dash(r.description), dash(r.manufacturer), dash(r.model), r.qty]);

/** The BOM as an Excel file (see xlsx.ts). */
export const bomToXlsx = (bom: Bom): Record<string, string> => xlsxFiles("BOM", COLUMNS, table(bom));

/** A program that opens the CSV takes =, +, - and @ at the start for a formula. In front of a ' it is a text. */
const asText = (v: string | number) => (typeof v === "string" && /^[=+@\t\r]|^-(?![\d.,]*$)/.test(v) ? `'${v}` : v);

/** The BOM as CSV for other programs (header + one row per part; CRLF, quoted cells). */
export function bomToCsv(bom: Bom): string {
  const cell = (v: string | number) => String(asText(v));
  const quoted = (v: string | number) => (/[",\r\n]/.test(cell(v)) ? `"${cell(v).replace(/"/g, '""')}"` : cell(v));
  return [COLUMNS.map((c) => c.head), ...table(bom)].map((row) => row.map(quoted).join(",") + "\r\n").join("");
}
