/** The sheets of a layout with a cabinet as small pictures: only the panel, and the panel in its cabinet. For the windows where people
 *  choose between them (SheetChoice). */
import { useMemo } from "react";
import { buildBom } from "../model/bom";
import { typedTwice } from "../model/cabinetBom";
import { missingOptions } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import type { Library } from "../model/types";
import { composeCabinetPages } from "../render/cabinetPages";
import { svgUrl } from "../render/embedSvg";
import { composePageSvg, type Paper } from "../render/page";
import { usePictures } from "../store/usePictures";

export function useSheets(model: InCabinet, library: Library, paper: Paper) {
  const [pictures, load] = usePictures(model.cabinet.drawing.id);
  const panel = useMemo(() => svgUrl(composePageSvg(model, library, paper).svg), [model, library, paper]);
  const both = useMemo(() => {
    if (!pictures) return null;
    const { svgs, scales } = composeCabinetPages(model, library, pictures, paper);
    return { urls: svgs.map(svgUrl), scale: `Scale: cabinet 1:${scales[0]}, panel 1:${scales[1]}`, missing: missingOptions(model.cabinet, pictures) };
  }, [model, library, paper, pictures]);
  const twice = useMemo(() => typedTwice(model, buildBom(model, library).rows).length, [model, library]);
  return {
    panel, both, load,
    /** The drawing of the cabinet: undefined = on its way, null = no answer. */
    pictures,
    /** What a person should know about the list of materials, "" = nothing. */
    bomSays: !twice ? "" : `${twice === 1 ? "1 line" : `${twice} lines`} of the BOM may be counted twice. Open the BOM and look at ${twice === 1 ? "it" : "them"} first.`,
  };
}
export type Sheets = ReturnType<typeof useSheets>;
