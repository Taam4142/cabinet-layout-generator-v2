/**
 * Local layout file I/O — the always-available fallback (offline, or anti-lock-in
 * export). Saves an envelope { model, library } so custom/uploaded parts round-trip
 * too; tolerates a bare model file. The caller still runs the model through
 * validate() (against the merged library) before using it. The pictures of the
 * cabinet come along: the file has to work where nobody has that cabinet.
 */
import { fileStem } from "../model/filename";
import { SEED_LIBRARY } from "../model/library";
import { readPictures } from "../model/cabinet";
import type { CabinetPictures, LayoutModel, Library } from "../model/types";
import { picturesOf } from "./cabinetStore";

const SCHEMA = "clg.layout.v1";

interface Envelope {
  schema: string;
  model: LayoutModel;
  library: Library; // non-seed items only
  cabinet_pictures?: CabinetPictures; // only with a cabinet
}

/** A layout out of a file. */
export interface LayoutFile {
  model: LayoutModel;
  library: Library;
  pictures: CabinetPictures | null;
}

function nonSeed(library: Library): Library {
  return Object.fromEntries(Object.entries(library).filter(([k]) => !(k in SEED_LIBRARY)));
}

/** The layout-file JSON — one envelope everywhere (⬇ download AND the bundle ZIP),
 *  so either re-imports via ⬆. */
export function layoutEnvelopeJson(model: LayoutModel, library: Library, pictures?: CabinetPictures | null): string {
  const env: Envelope = { schema: SCHEMA, model, library: nonSeed(library), ...(pictures && { cabinet_pictures: pictures }) };
  return JSON.stringify(env, null, 2);
}

/** What layoutEnvelopeJson made, or a bare model; null = not even JSON. */
export function parseLayoutFile(text: string): LayoutFile | null {
  try {
    const parsed = JSON.parse(text) as (Partial<Envelope> & LayoutModel) | null;
    if (parsed && parsed.schema === SCHEMA && parsed.model) {
      return { model: parsed.model, library: parsed.library ?? {}, pictures: readPictures(parsed.cabinet_pictures) };
    }
    return { model: parsed as unknown as LayoutModel, library: {}, pictures: null };
  } catch {
    return null;
  }
}

/** Answers false when the pictures of the cabinet are not in the file. It is made anyway: it may be the only copy. */
export async function downloadLayout(model: LayoutModel, library: Library): Promise<boolean> {
  const pictures = model.cabinet && await picturesOf(model.cabinet.drawing.id);
  const blob = new Blob([layoutEnvelopeJson(model, library, pictures)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileStem(model.project.name)}.layout.json`;
  a.click();
  URL.revokeObjectURL(url);
  return pictures !== null;
}

/** Open a file picker → the layout (or null on cancel / parse error). */
export function pickLayoutFile(): Promise<LayoutFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(parseLayoutFile(String(reader.result)));
      reader.onerror = () => resolve(null);
      reader.readAsText(file);
    };
    input.click();
  });
}
