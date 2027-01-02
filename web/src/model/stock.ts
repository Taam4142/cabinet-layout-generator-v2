/** What the shop buys by length and cuts itself (pure): the wire ducts on the plate, one line in the parts list for each size. The lengths are for
 *  checking, so they stand in the window of the parts list (BomModal.tsx). They are not in its rows, so no file can have them. */
import { cutOut, type Cut } from "./cutting";
import { ductDrawable } from "./resolve";
import type { Duct, LayoutModel } from "./types";

/** A wire duct is sold in this length. */
export const DUCT_UNIT_MM = 2000;

export interface StockLine {
  /** Says what it is, in the project too: whatever somebody typed for 40X60 belongs to 40X60. */
  key: string;
  kind: "duct";
  itemNo: string;
  description: string;
  /** How long one is that the shop buys. */
  unit: number;
  cut: Cut;
}

/** As it stands on the duct. */
const sizeOf = (d: Duct): string => `${d.width_mm}X${d.label_h_mm}`;

/** The wide ones first. */
export function stockLines({ ducts }: LayoutModel): StockLine[] {
  const bySize = new Map<string, Duct[]>();
  for (const d of ducts) if (ductDrawable(d)) bySize.set(sizeOf(d), [...(bySize.get(sizeOf(d)) ?? []), d]);
  return [...bySize].sort(([, [a]], [, [b]]) => b.width_mm - a.width_mm || b.label_h_mm - a.label_h_mm).map(([size, all]) => ({
    key: `duct ${size}`, kind: "duct", itemNo: "WIRE DUCT", description: `WIRE DUCT ${size} MM, ${DUCT_UNIT_MM / 1000} M`,
    unit: DUCT_UNIT_MM, cut: cutOut(all.map((d) => d.length_mm), DUCT_UNIT_MM),
  }));
}
