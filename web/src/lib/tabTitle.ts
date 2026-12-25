import { useEffect } from "react";

const APP = "Cabinet Layout Generator";

/** The name of the browser tab. The layout comes first: a tab shows only the beginning. */
export const tabTitle = (layout: string): string => (layout.trim() ? `${layout.trim()} · ${APP}` : APP);

/** Several layouts can be open in several tabs. After signing out the tab names none. */
export function useTabTitle(layout: string) {
  useEffect(() => {
    document.title = tabTitle(layout);
    return () => { document.title = APP; };
  }, [layout]);
}
