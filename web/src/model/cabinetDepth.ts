/**
 * How deep things are in a cabinet (pure): where its front door, its second door and the mounting plate are, seen from the side. The
 * app looks for them in the lines of the maker. Where the drawing doesn't show one, somebody types it. All in mm behind the front of
 * the cabinet itself (`geometry.body`), so a door that is mounted in front of that is below 0.
 */
import { readLines, straight, type Edge } from "./cabinetLines";
import { withSides } from "./cabinetSides";
import type { CabinetGeometry, CabinetPictures, LayoutCabinet } from "./types";

export interface Inside {
  /** The outside of the front door. What is mounted on it reaches from here to the back. */
  front: number;
  /** The same of the second door. null = there is none, or nobody knows where it is. */
  door2: number | null;
  /** The front of the mounting plate. null = nobody knows. */
  plate: number | null;
}

/** The plate in the side view is as high as in the plate view, and at the same height. Its edges can be bent: then it is some mm shorter.
 *  It is in the back half: a second door can be about as high. */
const BENT = 12;
/** A door and the plate are never nearer to each other. */
const ROOM = 50;
/** A second door is at least so far behind the edge of the cabinet, and so much lower than the front door. */
const BEHIND = 10;
const LOWER = 3;

const long = (e: Edge): number => e.to - e.from;
const rounded = (mm: number): number => +mm.toFixed(1);

/** `pictures` = as the maker drew them. */
export function findInside(geometry: CabinetGeometry, pictures: CabinetPictures): Inside {
  const { body, panel, views } = geometry, high = panel.height_mm;
  const { upright } = straight(readLines(withSides(pictures, geometry, ["right"]).right ?? ""), { w: Infinity, h: 0.5 * high });
  const edges = upright.filter((e) => e.at < body.depth_mm).sort((a, b) => a.at - b.at);
  // from the front: its own door is the first thing that is as high as the plate
  const door = edges.find((e) => long(e) > 0.9 * high);
  const front = door && door.at < body.depth_mm / 2 ? door.at : 0;

  const off = (e: Edge) => Math.max(Math.abs(e.from - panel.y_mm), Math.abs(e.to - panel.y_mm - high));
  const like = edges.filter((e) => e.at > body.depth_mm / 2 && off(e) <= BENT), best = Math.min(...like.map(off));
  const plate = like.find((e) => off(e) < best + 1)?.at ?? null; // the same plate has a front and a back

  let door2: number | null = null;
  if (views.door2 && door) {
    const before = edges.filter((e) => e.at < (plate ?? body.depth_mm) - ROOM), own = before.filter((e) => long(e) >= long(door) - LOWER); // the front door and the edge of the cabinet
    door2 = before.find((e) => e.at >= own[own.length - 1].at + BEHIND)?.at ?? null;
  }
  return { front: rounded(front), door2: door2 === null ? null : rounded(door2), plate: plate === null ? null : rounded(plate) };
}

/** What counts for this project: what somebody typed there, then what is typed in the list of cabinets, then what the app found. */
export function insideOf(c: LayoutCabinet, found: Inside): Inside {
  const { plate_at_mm, views } = c.drawing.geometry;
  return { front: found.front, door2: views.door2 ? c.door2_at_mm ?? found.door2 : null, plate: c.plate_at_mm ?? plate_at_mm ?? found.plate };
}
