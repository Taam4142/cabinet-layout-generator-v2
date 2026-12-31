import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { CabinetPictures } from "../model/types";
import { knownPictures, picturesOf, watchPictures } from "./cabinetStore";

/** The pictures of a cabinet: undefined = on the way, null = no answer. The function asks again, for all who use them. */
export function usePictures(id: string | undefined): [CabinetPictures | null | undefined, () => Promise<unknown>] {
  const pictures = useSyncExternalStore(watchPictures, () => (id ? knownPictures(id) : undefined));
  const load = useCallback(async () => (id ? picturesOf(id) : null), [id]);
  useEffect(() => { void load(); }, [load]);
  return [pictures, load];
}
