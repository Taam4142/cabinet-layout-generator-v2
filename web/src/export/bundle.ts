/**
 * Portable bundle export (Phase 3, CLAUDE.md §5/§6 "free + portable, every layer"):
 * one ZIP holding the layout JSON envelope (the same file ⬇/⬆ use) plus the raw
 * DXF of every placed uploaded part — so an engineer keeps a complete, offline,
 * vendor-free copy of the drawing even if a free tier disappears.
 *
 * The DXFs come from the ezdxf service block store (the browser never held them);
 * a missing block, or no pictures for the cabinet, fails the bundle loudly rather than
 * shipping an incomplete ZIP.
 */
import JSZip from "jszip";
import type { LayoutModel, Library } from "../model/types";
import { bundleParts, partFileNames } from "../model/bundle";
import { fileStem } from "../model/filename";
import { layoutEnvelopeJson } from "../store/localFile";
import { picturesOf } from "../store/cabinetStore";
import { fetchBlock } from "../service/dxfClient";
import { Plain } from "../lib/why";

function readme(model: LayoutModel, n: number): string {
  return [
    `Cabinet Layout Generator — portable bundle`,
    `Project: ${model.project.name || "Untitled"}`,
    `Exported: ${new Date().toISOString()}`,
    ``,
    `layout.json   the full layout (open it in the editor via the ⬆ toolbar button)`,
    `parts/*.dxf   the ${n} uploaded equipment drawing${n === 1 ? "" : "s"} this layout places`,
    ``,
    `Nothing else is needed: re-upload the DXFs to rebuild the parts library anywhere.`,
  ].join("\n");
}

/** Build + download `<name>.bundle.zip`. Throws (via the caller's run()) on any
 *  missing block so the user never gets a silently-incomplete bundle. */
export async function downloadBundle(model: LayoutModel, library: Library): Promise<void> {
  const parts = bundleParts(model, library);
  const pictures = model.cabinet && await picturesOf(model.cabinet.drawing.id);
  if (pictures === null) throw new Plain("The pictures of the cabinet didn't load. Check your internet connection and try again.");
  const zip = new JSZip();
  zip.file("layout.json", layoutEnvelopeJson(model, library, pictures));
  zip.file("README.txt", readme(model, parts.length));
  // fetch sequentially — free-tier service; a bundle has a handful of parts
  const names = partFileNames(parts);
  for (const [i, p] of parts.entries()) {
    zip.file(names[i], await fetchBlock(p));
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileStem(model.project.name)}.bundle.zip`;
  a.click();
  URL.revokeObjectURL(url);
}
