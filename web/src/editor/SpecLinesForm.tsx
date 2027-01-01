/**
 * The spec lines of a cabinet, at the right side of its tab: ten boxes, five for each column of the sheet. One box is one line. The
 * drawing changes while somebody types, and all that is typed in one box is one Undo step. A team can keep the lines of a series.
 */
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import NoAnswer from "../lib/NoAnswer";
import {
  addSaved, addSize, addSteel, boxesOf, cleanLine, firstBox, isTooLong, lostBySaving, pasteLines, ROWS, setLine, toSaved, withLines,
} from "../model/specLines";
import type { LayoutCabinet } from "../model/types";
import { savedLines, saveLines } from "../store/specLinesStore";

interface Props {
  cabinet: LayoutCabinet;
  /** Who is signed in. null = nobody, so nothing can be saved for the team. */
  userId: string | null;
  /** One Undo step. `again`: it goes on with the step before. */
  onChange: (f: (c: LayoutCabinet) => LayoutCabinet, again?: boolean) => void;
  /** Back to the rest of the cabinet. */
  onDone: () => void;
}

const COLUMNS = ["Left column", "Right column"];

export default function SpecLinesForm({ cabinet, userId, onChange, onDone }: Props) {
  const { brand, series } = cabinet.drawing, boxes = boxesOf(cabinet), fields = useRef<(HTMLInputElement | null)[]>([]);
  const [says, setSays] = useState("");

  const first = useRef(firstBox(cabinet)); // whoever comes here wants to type
  useEffect(() => { fields.current[first.current]?.focus(); }, []);

  /** The box that somebody types in, and what was there before. */
  const typing = useRef<{ box: number; before: string } | null>(null);
  function type(i: number, text: string) {
    const again = typing.current?.box === i;
    if (!again) typing.current = { box: i, before: boxes[i] };
    onChange((c) => setLine(c, i, text), again);
    setSays("");
  }
  function leave(i: number) {
    const was = typing.current;
    typing.current = null;
    if (was?.box === i && cleanLine(boxes[i]) !== boxes[i]) onChange((c) => setLine(c, i, cleanLine(boxes[i])), true);
  }
  function keys(e: KeyboardEvent, i: number) {
    if (e.key === "Enter") { e.preventDefault(); fields.current[i + 1]?.focus(); }
    if (e.key !== "Escape") return;
    const was = typing.current;
    typing.current = null;
    if (was) onChange((c) => setLine(c, i, was.before), true); else onDone();
  }
  /** One box is one line. So what was copied as several lines goes into several boxes. */
  function paste(e: ClipboardEvent<HTMLInputElement>, i: number) {
    const [one = "", ...others] = e.clipboardData.getData("text").split(/[\r\n]+/).filter((t) => t.trim());
    if (!others.length) return;
    e.preventDefault();
    const field = e.currentTarget, text = field.value.slice(0, field.selectionStart ?? 0) + one + field.value.slice(field.selectionEnd ?? field.value.length);
    const { last, left } = pasteLines(cabinet, i, cleanLine(text), others);
    onChange((c) => pasteLines(c, i, cleanLine(text), others).cabinet, typing.current?.box === i);
    typing.current = null;
    fields.current[last]?.focus();
    setSays(left ? `${left} of the lines had no empty box.` : "");
  }

  /* the lines of this series, for everybody */
  const [saved, setSaved] = useState<string[] | null>(); // undefined = on the way, null = no answer
  const load = useCallback(async () => setSaved(await savedLines({ brand, series })), [brand, series]);
  useEffect(() => { void load(); }, [load]);
  const [busy, setBusy] = useState(false);
  const change = (f: (c: LayoutCabinet) => LayoutCabinet) => { typing.current = null; setSays(""); onChange(f); };
  /** Grey when it would change nothing. */
  const button = (label: string, f: (c: LayoutCabinet) => LayoutCabinet, title: string) => {
    const off = f(cabinet) === cabinet;
    return <button type="button" disabled={off} title={off ? "It is there already, or there is no empty box" : title} onClick={() => change(f)}>{label}</button>;
  };
  async function save() {
    if (!saved || !userId) return;
    const lines = toSaved(cabinet), lost = lostBySaving(cabinet, saved);
    if (lost.length && !window.confirm(`Other lines are saved for ${series}. These would be gone, for everybody:\n\n${lost.map((t) => `- ${t}`).join("\n")}\n\nSave yours in their place?`)) return;
    setBusy(true);
    const ok = await saveLines({ brand, series }, lines, userId);
    setBusy(false);
    if (ok) setSaved(lines);
    setSays(ok ? `Saved for ${series}. Your other projects do not change.` : "Not saved: the server said no or didn't answer. Try again.");
  }

  const box = (i: number) => (
    <div key={i}>
      <input ref={(el) => { fields.current[i] = el; }} type="text" aria-label={`${COLUMNS[Math.floor(i / ROWS)]}, line ${(i % ROWS) + 1}`} value={boxes[i]} spellCheck={false}
        onChange={(e) => type(i, e.target.value)} onBlur={() => leave(i)} onKeyDown={(e) => keys(e, i)} onPaste={(e) => paste(e, i)} />
      {isTooLong(boxes[i]) && <p className="why">Too long, so it is printed smaller.</p>}
    </div>
  );
  return (
    <div className="spec-form">
      <h3>Spec lines <button type="button" className="link" onClick={onDone}>Done</button></h3>
      <p className="muted small">At the bottom right of the sheet with the cabinet. The app adds the “-”.</p>
      <div className="panel-actions">
        {saved?.length ? button(`Use saved ${series} lines`, (c) => addSaved(c, saved), "They go into the empty boxes") : <button type="button" disabled>Use saved {series} lines</button>}
        {button("Add size", addSize, "The size of this cabinet, as in the list")}
        {button("Add steel", addSteel, cabinet.drawing.geometry.steel_mm ? "How thick its steel is, as the maker says" : "Nobody knows yet how thick its steel is: type the number in place of the X")}
      </div>
      {saved === null && <NoAnswer onRetry={load}>{`The saved ${series} lines didn't load.`}</NoAnswer>}
      {saved?.length === 0 && <p className="why">Nothing is saved for {series} yet.</p>}
      {COLUMNS.map((name, column) => (
        <fieldset key={name}>
          <legend>{name}</legend>
          {boxes.slice(0, ROWS).map((_, i) => box(column * ROWS + i))}
        </fieldset>
      ))}
      <div className="panel-actions">
        {userId && <button type="button" disabled={!cabinet.lines || !saved || busy} title={`For everybody, in the next projects with a ${series} cabinet`} onClick={() => void save()}>{busy ? "Saving…" : `Save for ${series}`}</button>}
        <button type="button" className="danger" disabled={!cabinet.lines} onClick={() => change((c) => withLines(c, []))}>Delete all</button>
      </div>
      <p className="says small" role="status">{says}</p>
    </div>
  );
}
