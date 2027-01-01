/**
 * Back closes the window on top, not the app. As long as a window is open there is one more step in the history of the browser, and Back
 * takes that one. It goes away again with the last window, so Back means the same as before then.
 */
const MARK = "clgWindow";
const windows: (() => void)[] = []; // what Back does, the last one is on top
let step = false, mine = 0, timer = 0;

/** After everything of this moment: one window may close and the next one open at once. */
function settle(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (windows.length && !step) { history.pushState({ ...history.state, [MARK]: true }, ""); step = true; }
    else if (!windows.length && step) { step = false; mine++; history.back(); }
  });
}

function pressed(): void {
  if (mine) { mine--; return; } // that was settle()
  if (!step) return;
  step = false;
  windows.at(-1)?.();
  settle(); // it may have asked, and stayed open
}

/** A window opens. Gives back: it is closed. */
export function onBackKey(close: () => void): () => void {
  if (!windows.length && !step) window.addEventListener("popstate", pressed);
  windows.push(close);
  settle();
  return () => { windows.splice(windows.indexOf(close), 1); settle(); };
}
