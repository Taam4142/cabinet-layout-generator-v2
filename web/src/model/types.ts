/**
 * The layout model — the SINGLE SOURCE OF TRUTH.
 *
 * Fabric.js is only a view; every export (DXF/PDF/PNG/SVG) renders from THIS model,
 * never from the canvas. See SKILL.md §4 and CLAUDE.md §2.
 *
 * Units: millimetres (mm) throughout. Origin: top-left, +x right, +y DOWN
 * (the editor convention). Conversion to DXF bottom-left happens in exactly one
 * place — see geometry.ts `topLeftToBottomLeft`. (CLAUDE.md §4.)
 */

export type RotDeg = number; // degrees; presets 0/90/180/270 but any angle allowed

/** Where a label is pinned. */
export type LabelAnchor = `element:${string}` | `group:${string}`;

export interface ProjectMeta {
  id: string;
  name: string;
  panel_tag: string;
  rev: string;
  /**
   * Title-block fields (AMR sheet template — see model/sheet.ts). All optional
   * and human-entered; blank prints blank/"-", never invented (CLAUDE.md §0).
   * `title2` is the second TITLE line (e.g. "CABINET LAYOUT"); `sheet_no` is
   * free text like "4 OF 26"; `by/chk/eng/appr` are the initials row.
   */
  title2?: string;
  project_no?: string;
  drawing_no?: string;
  sheet_no?: string;
  date?: string;
  rev_desc?: string;
  by?: string;
  chk?: string;
  eng?: string;
  appr?: string;
  client?: string;
  designer?: string;
}

export interface Plate {
  width_mm: number;
  height_mm: number;
  /** Editor convention; the only supported value. */
  origin: "top_left";
}

export interface LayoutDefaults {
  /** Default gap between adjacent equipment (QC/hardware tolerance). */
  gap_between_equipment_mm: number;
  /** Default minimum clearance from equipment to a wire duct. */
  clearance_equipment_to_duct_mm: number;
}

export interface Duct {
  id: string;
  x_mm: number;
  y_mm: number;
  /** Runs along the duct's orientation; the only geometry that may be free-dragged. */
  length_mm: number;
  /** Drawn thickness across the run; snaps to standard sizes. Affects layout. */
  width_mm: number;
  /** Second number of "40x60": how high it stands above the plate. Only for the label and the depth check
   *  (depth.ts), it never affects the layout. (brief §7 Req5) */
  label_h_mm: number;
  rot_deg: RotDeg;
}

/** A DIN rail under the parts of a row (rails.ts). Like a duct: its top left corner, and how long it is along its direction. 35 mm wide. */
export interface Rail {
  id: string;
  x_mm: number;
  y_mm: number;
  length_mm: number;
  /** 0 = flat, 90 = upright */
  rot_deg: RotDeg;
}

export interface Element {
  id: string;
  /** Resolves against the equipment library. */
  lib_key: string;
  tag: string;
  x_mm: number;
  y_mm: number;
  rot_deg: RotDeg;
  /** Per-instance gap before this element in its local run (overrides default). */
  gap_before_mm: number;
  /** Per-instance duct clearance (overrides default). */
  clearance_to_duct_mm: number;
  /** Non-null if this element belongs to an (exploded) group. */
  group_id: string | null;
  /**
   * Elements sharing a `pair_id` are a locked unit: they move together (drag /
   * arrow-nudge) and delete together, while staying distinct objects for BOM /
   * CAD block-count. Used by "Stopper with Label" (a stopper + its coincident
   * label plate). Undefined/null = standalone.
   */
  pair_id?: string | null;
  locked: boolean;
}

export interface Group {
  id: string;
  kind: "set";
  lib_key: string;
  count: number;
  internal_gap_mm: number;
  /**
   * Optional cap devices flanking the run (e.g. a D-DS2.5 end cover on a DS2.5
   * terminal strip). Part of the set: they move/rotate/delete/pack with it, count
   * in the BOM (untagged), and export as their own DXF blocks. Rail-aligned to
   * the members. Null/undefined = no cap on that side.
   */
  cap_start_key?: string | null;
  cap_end_key?: string | null;
  /** Optional auto-tag sequence, e.g. "B101". */
  tag_start: string | null;
  tag_step: number;
  x_mm: number;
  y_mm: number;
  rot_deg: RotDeg;
  /** When true, members become individually editable Elements. */
  exploded: boolean;
  label_id: string | null;
}

export interface Label {
  id: string;
  text: string;
  anchor: LabelAnchor;
  dx_mm: number;
  dy_mm: number;
  rot_deg: RotDeg;
}

export interface DisplayPrefs {
  show_row_clearance_dims: boolean;
  snap_enabled: boolean;
}

/**
 * A manual Bill-of-Materials line for something that the app doesn't count: outlets,
 * cables, and without a cabinet in the layout also that and what is on its doors. All
 * fields human-entered; merged into the BOM after the counted rows. (Never invented — CLAUDE.md §0.)
 */
export interface BomExtra {
  id: string;
  item_no: string;      // free text: "1", "FAN01, FAN02", "FLOURESCENT"…
  description: string;
  manufacturer: string;
  model: string;
  qty: number;
  /** It looks like a line that the app counts, and somebody said: both are right (cabinetBom.ts). */
  keep?: true;
}

/** What somebody typed for a line that the app counts. */
export interface BomText { item_no?: string; description?: string; manufacturer?: string; model?: string }

export interface LayoutModel {
  project: ProjectMeta;
  plate: Plate;
  defaults: LayoutDefaults;
  ducts: Duct[];
  elements: Element[];
  groups: Group[];
  labels: Label[];
  display: DisplayPrefs;
  /** Manual BOM-only lines (cabinet, name plates, fans…); optional. */
  bom_extras?: BomExtra[];
  /** Typed in the parts list for what the shop cuts itself, for example who makes the wire ducts. The key says for which line (stock.ts). */
  bom_texts?: Record<string, BomText>;
  /** DIN rails; optional. A layout from before 2027 has none until somebody adds them. */
  rails?: Rail[];
  /** The cabinet the panel is built into; optional. Nothing on the panel depends on it. */
  cabinet?: LayoutCabinet;
}

/* -------------------------------- Cabinet -------------------------------- */

export interface Rect {
  x_mm: number;
  y_mm: number;
  width_mm: number;
  height_mm: number;
}

/** `door2` = a second door behind the first one ("Inner" for people), `inner` = open, with the panel ("Plate"). `left` and `right` as somebody
 *  sees them who stands in front of it; a maker often draws only one of them. */
export type CabinetView = "front" | "door2" | "inner" | "left" | "right";

/**
 * One cabinet of the list. It NEVER changes under one id: an edit makes a new one and takes the old one off the
 * list. So a layout keeps this copy for good, and the pictures, which are big, are stored once for all layouts.
 */
export interface Cabinet {
  id: string;
  brand: string;
  series: string;
  model: string;
  type: "floor" | "wall" | "pole";
  /** The size it is sold with, e.g. 600 × 900 × 250. The drawing can differ: `geometry.body`. */
  width_mm: number;
  height_mm: number;
  depth_mm: number;
  geometry: CabinetGeometry;
}

/** Real mm. Places in a view count from the top left corner of the body, so a roof that sticks out starts below 0. */
export interface CabinetGeometry {
  body: { width_mm: number; height_mm: number; depth_mm: number };
  /** How far the picture of each view reaches. */
  views: Partial<Record<CabinetView, Rect>>;
  /** The maker's own mounting panel, in the inner view. */
  panel: Rect;
  /** Nuts and screws that hold it: the middle of each, from the top left corner of the panel. */
  nuts: { x_mm: number; y_mm: number; d_mm: number }[];
  /** What the maker has drawn already, a fan for example: to be counted, not drawn again. */
  drawn?: { description: string; qty: number }[];
  /** The mounting plate, so far behind the front of the body. Only where somebody typed it: else the app looks for it in the side
   *  view (cabinetDepth.ts). */
  plate_at_mm?: number;
  /** How thick its steel is. The maker writes it into the title block, or somebody typed it. */
  steel_mm?: number;
}

/** What a project chooses for its cabinet (cabinetOptions.ts). Not there = as the maker drew it. */
export interface CabinetOptions {
  /** The side of the door where the lock is. The hinges are on the other one. */
  side?: "left" | "right";
  /** One handle in place of the round locks. */
  lock?: "handle";
  /** The middle of that handle, mm from the top of the cabinet. Not there = half height of the door. */
  handle_y_mm?: number;
  /** A master key lock: below or above the handle, or its middle in mm from the top. Without a handle both words mean half height. */
  master_key?: "below" | "above" | number;
  /** A limit switch: is the door open? */
  limit_switch?: true;
  /** An LED lamp. The width of the cabinet decides which one. */
  lamp?: true;
}

/** An operator panel, a name plate, a pilot lamp, a push button, a selector switch, a meter, or a part out of the library. */
export type DoorKind = "hmi" | "plate" | "lamp" | "button" | "selector" | "meter" | "own";
/** A part on a door of the cabinet, or inside beside the panel. */
export interface DoorPart {
  id: string;
  kind: DoorKind;
  /** The view that it is in: the front door, the second door, or inside (only a part out of the library). */
  on: "front" | "door2" | "inner";
  /** Its middle, from the top left corner of the cabinet: where the hole is. */
  x_mm: number;
  y_mm: number;
  /** As large as people see it. One out of the library has the size from there. */
  width_mm: number;
  height_mm: number;
  /** For the parts list. */
  tag: string;
  /** Printed under it. A name plate has its lines here, up to three. */
  text: string;
  /** Who makes it, and which one: an operator panel. */
  brand?: string;
  model?: string;
  /** What a meter shows: V, A, Hz … A power meter shows many, then there is none. */
  unit?: string;
  /** Of a lamp or a button, for the parts list. The drawing has no colours. */
  colour?: string;
  /** Which part of the library ("own"). */
  lib_key?: string;
  /** So far it reaches behind the door, if somebody typed it. Else as usual (depth.ts). */
  depth_mm?: number;
  /** Nobody has confirmed its size: an operator panel that isn't in the list. */
  confirm?: true;
}
/** A fan or a filter on a side of the cabinet. What people see of it from outside is its cover (covers.ts). */
export interface Cover {
  side: "left" | "right";
  inch: 4 | 6;
  /** Its middle, mm from the top of the cabinet. Left and right it is always in the middle of the side. */
  y_mm: number;
  /** So far it reaches into the cabinet, if somebody typed it. Else as usual (depth.ts). */
  depth_mm?: number;
}
export interface LayoutCabinet extends CabinetOptions {
  drawing: Cabinet;
  /** On its doors, in the order in which they are drawn. */
  parts?: DoorPart[];
  /** On its sides, up to two of each. */
  fans?: Cover[];
  filters?: Cover[];
  /** So far behind the front of the cabinet are the mounting plate and the second door in this project, if somebody typed it: the
   *  drawing doesn't always show them (cabinetDepth.ts). */
  plate_at_mm?: number;
  door2_at_mm?: number;
  /** Text at the bottom right of its sheet (specLines.ts), as somebody typed it: 1 to 5 are the left column, 6 to 10 the right one. "" = nothing there. */
  lines?: string[];
  /** Typed in the parts list, for example who makes the red lamps. The key says for which line (cabinetBom.ts). */
  bom?: Record<string, BomText>;
}

/** The lines of each view: SVG path data in mm, with the same zero point as the places. */
export type CabinetPictures = Partial<Record<CabinetView, string>>;

/* ----------------------------- Library items ----------------------------- */

/** Common fields for every library entry. */
interface LibItemBase {
  lib_key: string;
  /** Short display name (sidebar label + BOM fallback description). */
  name: string;
  /**
   * BOM part data (Ref 05 shop-drawing BOM columns). Human-entered, NEVER invented
   * (CLAUDE.md §0) — absent values render as "-". `description` is the long spec
   * line (falls back to `name`); `manufacturer`/`model` are the orderable identity.
   */
  manufacturer?: string;
  model?: string;
  description?: string;
  /** Functional band 1..6 (Ref 05 §5), used by optional auto-pack. */
  band?: number;
  /** True while a dimension is an unconfirmed estimate (Ref 05 §9). */
  confirm?: boolean;
  /**
   * Distance (mm) from the part's TOP edge down to the DIN-rail centerline — the
   * common mounting reference parts align to. Undefined = the part's vertical
   * centre (height/2). Used by the editor's rail-snap alignment. (brief §7 / DIN)
   */
  rail_offset_mm?: number;
  /** true: it doesn't sit on a DIN rail (a receptacle, a modem), false: it does. Not there: its category says it (rails.ts). */
  off_rail?: boolean;
  /** So far it stands out from the plate, with its rail; on a door: so far behind it. Out of a data sheet, never guessed: not there
   *  = nobody typed it yet, and then the depth check leaves the part out (depth.ts). */
  depth_mm?: number;
}

/** Uploaded DXF: the ezdxf service holds block + SVG + measured size. */
export interface DxfLibItem extends LibItemBase {
  source: "dxf";
  width_mm: number;
  height_mm: number;
  /** Storage id of the retained DXF block (re-embedded on DXF export). */
  block_ref: string;
  /** Reference/inline SVG for the editor view. */
  svg_ref: string;
}

/** Built-in parametric symbol, drawn identically in SVG and DXF. */
export interface SymbolLibItem extends LibItemBase {
  source: "symbol";
  symbol: "pilot_lamp" | "push_button" | "selector";
  width_mm: number;
  height_mm: number;
}

/** Custom rectangle: typed size + name that auto-fits inside (wraps, never overflows). */
export interface RectLibItem extends LibItemBase {
  source: "rect";
  width_mm: number;
  height_mm: number;
  /**
   * Label-plate parts (e.g. the stopper marker): instead of a tag above the part,
   * the tag is drawn CENTERED and vertical (rotated, like "AC-L"), ~0.6× the
   * width. Used for the coincident label in "Stopper with Label". (BOM: still a
   * distinct countable part.)
   */
  label_plate?: boolean;
  /**
   * Generic placeholder device (no CAD yet): a plain rectangle the engineer sizes
   * and names per-instance. Its `name` (model / part number) is drawn centered
   * inside the box, auto-fit so it never overflows; the element `tag` still shows
   * above. Each placement is its own library item, so editing one doesn't touch
   * the others.
   */
  custom?: boolean;
}

export type LibItem = DxfLibItem | SymbolLibItem | RectLibItem;

/** Keyed by lib_key. */
export type Library = Record<string, LibItem>;

/**
 * The open layout as the editor holds it: the drawing + the parts only this layout has
 * (custom parts, label plates, uploads that aren't shared). Undo covers both, Save stores both.
 */
export interface LayoutDoc {
  model: LayoutModel;
  parts: Library;
}
