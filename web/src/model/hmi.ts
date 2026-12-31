/**
 * Operator panels (HMI) and their sizes in mm, out of the documents of the makers (read 2026-12-31): Siemens manuals Basic Panels
 * 2nd Generation 10/2024 and Comfort Panels 07/2022 · Samkoon Product Selection Guide 2022-10-26 · Mitsubishi specifications GT21,
 * GT25 and GOT Simple · IDEC HG series catalog and HG2J brochure. A project keeps the size of its own: a change here never
 * changes a drawing. Whoever cuts a door looks into the document of the maker first.
 */
import type { Size } from "./geometry";

export interface Hmi {
  brand: string;
  model: string;
  /** diagonal of the screen */
  inch: number;
  /** what people see on the door */
  front: Size;
  /** the hole in the door */
  hole: Size;
  /** behind the door */
  depth: number;
  /** the screen, where the maker says it */
  screen?: Size;
}

const hmi = (brand: string, model: string, inch: number, [w, h]: [number, number], [hw, hh]: [number, number], depth: number, screen?: [number, number]): Hmi =>
  ({ brand, model, inch, front: { w, h }, hole: { w: hw, h: hh }, depth, ...(screen && { screen: { w: screen[0], h: screen[1] } }) });

export const HMIS: readonly Hmi[] = [
  // Samkoon
  hmi("Samkoon", "SK-102QS", 10.2, [273, 211], [259, 201], 44),
  hmi("Samkoon", "SK-102QT", 10.2, [273, 211], [259, 201], 44),
  hmi("Samkoon", "EA-043A", 4.3, [138, 86], [132, 80], 38),
  hmi("Samkoon", "SK-043HE", 4.3, [173, 95], [163, 85], 39),
  hmi("Samkoon", "SK-043HS", 4.3, [173, 95], [163, 85], 39),
  hmi("Samkoon", "SK-070ME", 7, [205, 145], [192, 138], 40),
  hmi("Samkoon", "SK-070MS", 7, [205, 145], [192, 138], 40),
  hmi("Samkoon", "EA-070B", 7, [205, 145], [192, 138], 40),
  hmi("Samkoon", "SK-070GE", 7, [225, 153], [210, 144], 40),
  hmi("Samkoon", "SK-070GS", 7, [225, 153], [210, 144], 40),
  hmi("Samkoon", "SK-102CE", 10.2, [274, 180], [255, 167], 40),
  hmi("Samkoon", "SK-102CS", 10.2, [274, 180], [255, 167], 40),
  hmi("Samkoon", "SK-102HE", 10.2, [275, 211], [259, 201], 44),
  hmi("Samkoon", "SK-102HS", 10.2, [275, 211], [259, 201], 44),
  hmi("Samkoon", "SK-121FE", 12.1, [340, 256], [330, 246], 54),
  hmi("Samkoon", "SK-121FS", 12.1, [340, 256], [330, 246], 54),
  hmi("Samkoon", "SK-156QS", 15.6, [395, 257], [383, 246], 31),
  // Siemens
  hmi("Siemens", "KTP400 Basic", 4.3, [140, 116], [123, 99], 35, [95, 53.9]),
  hmi("Siemens", "KTP700 Basic", 7, [214, 158], [197, 141], 39, [154.1, 85.9]),
  hmi("Siemens", "MTP700 Unified Basic", 7, [214, 158], [197, 141], 36),
  hmi("Siemens", "KTP900 Basic", 9, [267, 182], [251, 166], 40, [198, 111.7]),
  hmi("Siemens", "KTP1200 Basic", 12, [330, 245], [310, 221], 55, [261.1, 163.2]),
  hmi("Siemens", "TP700 Comfort", 7, [214, 158], [197, 141], 62.8),
  hmi("Siemens", "TP900 Comfort", 9, [274, 190], [250, 166], 63.1),
  hmi("Siemens", "TP1200 Comfort", 12, [330, 241], [310, 221], 64.3),
  hmi("Siemens", "TP1500 Comfort", 15, [415, 310], [396, 291], 73.2),
  // Mitsubishi
  hmi("Mitsubishi", "GS2107-WTBD", 7, [206, 155], [191, 137], 50, [154, 85.9]),
  hmi("Mitsubishi", "GS2110-WTBD", 10, [272, 214], [258, 200], 56, [222, 132.5]),
  hmi("Mitsubishi", "GS2512-WXTBD", 12.1, [299, 219], [290.5, 210.5], 48),
  hmi("Mitsubishi", "GT2107-WTBD", 7, [189, 142], [180.5, 133.5], 48, [152.4, 91.44]),
  hmi("Mitsubishi", "GT2507-WTBD", 7, [189, 142], [180.5, 133.5], 48, [152.4, 91.44]),
  hmi("Mitsubishi", "GT2510-WXTBD", 10.1, [252, 194], [243.5, 185.5], 48, [216.96, 135.6]),
  hmi("Mitsubishi", "GT2512-WXTBD", 12.1, [299, 219], [290.5, 210.5], 48, [261.12, 163.2]),
  // IDEC
  hmi("IDEC", "HG1G", 4.3, [128, 102], [118, 92], 31.8, [95, 53.8]),
  hmi("IDEC", "HG2G-5T", 5.7, [167.2, 134.7], [153, 121], 54.4, [115.2, 86.4]),
  hmi("IDEC", "HG2G-V", 5.7, [167.2, 134.7], [153, 121], 54.4, [115.2, 86.4]),
  hmi("IDEC", "HG2J-7U", 7, [186, 128], [176.6, 118.6], 30.4, [154.08, 85.92]),
  hmi("IDEC", "HG3G-V8", 8.4, [231, 176], [219, 164], 54.4, [170.5, 127.9]),
  hmi("IDEC", "HG3G-VA", 10.4, [270, 212], [258, 200], 52.7, [210.4, 157.8]),
  hmi("IDEC", "HG4G-V", 12.1, [314, 240], [301.5, 227.5], 54.1, [245.8, 184.3]),
  hmi("IDEC", "HG5G-V", 15, [364.5, 291.5], [352, 279], 54.8, [304.1, 228.1]),
];

export const hmiOf = (brand: string | undefined, model: string | undefined): Hmi | undefined => HMIS.find((h) => h.brand === brand && h.model === model);
export const hmiBrands = (): string[] => [...new Set(HMIS.map((h) => h.brand))];
