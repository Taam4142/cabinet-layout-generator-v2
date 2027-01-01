/** Part drawings (DXF files) on their way into the library, one after the other. */
import type { UploadResult } from "../service/dxfClient";

export interface Upload {
  /** the one on its way: being sent, or measured and waiting for "Add" */
  now: { file: File; result?: UploadResult } | null;
  /** waiting for their turn */
  rest: File[];
  /** how many there were */
  of: number;
  /** what was not added, and why */
  problems: string[];
  /** what was chosen for the one before: files that come together often belong together */
  like?: { band: number; manufacturer: string; shared: boolean };
}

export const NO_UPLOAD: Upload = { now: null, rest: [], of: 0, problems: [] };

/** The next one's turn. When none is left, only what was not added stays in sight. */
export function next(u: Upload): Upload {
  const [file, ...rest] = u.rest;
  return file ? { ...u, now: { file }, rest } : { ...NO_UPLOAD, problems: u.problems };
}

/** More files. While one is on its way they wait behind it. `like`: what is chosen for the first one to begin with. */
export function queue(u: Upload, files: File[], problems: string[], like?: Upload["like"]): Upload {
  return u.now
    ? { ...u, rest: [...u.rest, ...files], of: u.of + files.length, problems: [...u.problems, ...problems] }
    : next({ ...NO_UPLOAD, rest: files, of: files.length, problems, like });
}

/** Leave out this one and all that wait. `why` is "" when somebody pressed Cancel: then a single file needs no message. */
export function stop({ now, rest, problems }: Upload, why = ""): Upload {
  const say = now && (why || rest.length > 0);
  return { ...NO_UPLOAD, problems: say ? [...problems, `${notAdded([now.file, ...rest])} ${why}`.trim()] : problems };
}

/** What a part can be drawn in, and how many mm one unit is. */
export const DRAWN_IN = [["mm", 1], ["inches", 25.4], ["cm", 10], ["m", 1000]] as const;

/** "36.07 × 89.92 mm": the measured size, if one unit of the drawing is `toMm` mm. */
export function sizeIn(measured: Pick<UploadResult, "width_mm" | "height_mm">, toMm: number): string {
  const mm = (n: number) => +(n * toMm).toFixed(n * toMm < 100 ? 2 : 1);
  return `${mm(measured.width_mm)} × ${mm(measured.height_mm)} mm`;
}

/** '"a.dxf" was not added.' */
export const notAdded = (files: { name: string }[]): string =>
  `${files.map((f) => `"${f.name}"`).join(", ")} ${files.length > 1 ? "were" : "was"} not added.`;

/** Why a file can't be used, or null. */
export function notDxf(name: string): string | null {
  const is = (ending: string) => name.toLowerCase().endsWith(ending);
  if (is(".dxf")) return null;
  return is(".dwg") ? "A .dwg can't be read. Save it as DXF in your CAD program and use that file." : "Only .dxf files can be used here.";
}

/** The files that can be sent, and a line for every other one. */
export function onlyDxf<F extends { name: string }>(files: F[]): { dxf: F[]; problems: string[] } {
  return {
    dxf: files.filter((f) => !notDxf(f.name)),
    problems: files.flatMap((f) => notDxf(f.name) ? [`${notAdded([f])} ${notDxf(f.name)}`] : []),
  };
}
