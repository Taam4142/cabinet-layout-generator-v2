/**
 * A window in front of the app, made with the browser's own <dialog>: Tab stays inside, the page behind can't be reached,
 * Escape closes only the window on top, and afterwards the focus is back where it was. Every window uses this one.
 *
 * Three zones: the title, what is in it (this scrolls when it is long), and the buttons, which are always in sight.
 *
 * It starts at the element with `data-focus`, else at the window itself, so that a screen reader begins with the title.
 */
import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { onBackKey } from "../lib/backKey";

interface Props {
  title: string;
  /** beside the title */
  action?: ReactNode;
  /** the buttons at the end */
  actions?: ReactNode;
  /** what didn't work; stands above the buttons */
  problem?: string | null;
  className?: string;
  /** Somebody wants to close it. It stays open as long as it is in the page, so this can also ask first, or go one step back. */
  onClose: () => void;
  /** A click beside the window closes it too. Not where people type: a wrong click would lose that. */
  closeOutside?: boolean;
  children: ReactNode;
}

export default function Modal({ title, action, actions, problem, className = "", onClose, closeOutside, children }: Props) {
  const id = useId();
  const box = useRef<HTMLDialogElement>(null);

  // a layout effect: its end runs while the window is still in the page, and only then the focus can go back
  useLayoutEffect(() => {
    const d = box.current!;
    d.showModal();
    const first = d.querySelector<HTMLElement>("[data-focus]");
    // on a phone a focused field brings up the keyboard, in front of the window
    const typing = first?.matches("input, textarea") && window.matchMedia("(pointer: coarse)").matches;
    (first && !typing ? first : d).focus({ preventScroll: true });
    d.querySelector(".modal-body")!.scrollTop = 0;
    return () => d.close();
  }, []);

  const closeNow = useRef(onClose);
  useEffect(() => { closeNow.current = onClose; });
  useEffect(() => onBackKey(() => closeNow.current()), []);

  const pressedOutside = useRef(false); // marking a text may end beside the window: only a press that began there counts
  const isOutside = (e: MouseEvent) => {
    const r = box.current!.getBoundingClientRect();
    return e.target === box.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };

  /** Not left to the browser: that one asks only the first time, the next Escape closes the window whatever the answer was. */
  const escape = (e: KeyboardEvent) => {
    const on = e.target as HTMLInputElement;
    if (e.key !== "Escape" || e.defaultPrevented || on.closest("dialog") !== box.current) return;
    if (on.type === "search" && on.value) return; // the first one clears the text
    e.preventDefault();
    e.stopPropagation(); // it means nothing for the drawing behind
    onClose();
  };
  /** The same with the Back key of a phone. */
  const closed = () => {
    if (!box.current || box.current.open) return;
    onClose();
    setTimeout(() => { if (box.current && !box.current.open) box.current.showModal(); });
  };

  return (
    <dialog ref={box} tabIndex={-1} className={`modal ${className}`} aria-labelledby={id} onKeyDown={escape}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={closed}
      onMouseDown={(e) => { pressedOutside.current = isOutside(e); }}
      onClick={(e) => { if (closeOutside && pressedOutside.current && isOutside(e)) onClose(); }}>
      <div className="modal-head"><h3 id={id}>{title}</h3>{action}</div>
      <div className="modal-body">{children}</div>
      {(actions || problem) && (
        <div className="modal-actions">
          {problem && <p className="modal-problem" role="alert">✗ {problem}</p>}
          {actions}
        </div>
      )}
    </dialog>
  );
}
