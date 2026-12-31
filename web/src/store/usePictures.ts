import { useCallback, useEffect, useRef, useState } from "react";
import type { CabinetPictures } from "../model/types";
import { picturesOf } from "./cabinetStore";

/** The pictures of a cabinet: undefined = on the way, null = no answer. The function asks again. */
export function usePictures(id: string | undefined): [CabinetPictures | null | undefined, () => Promise<void>] {
  const [got, setGot] = useState<{ id: string; pictures: CabinetPictures | null }>();
  const wanted = useRef(id);
  const load = useCallback(async () => {
    if (!id) return;
    const pictures = await picturesOf(id);
    if (wanted.current === id) setGot({ id, pictures }); // else another cabinet was chosen meanwhile
  }, [id]);
  useEffect(() => { wanted.current = id; void load(); }, [id, load]);
  return [got?.id === id ? got?.pictures : undefined, load];
}
