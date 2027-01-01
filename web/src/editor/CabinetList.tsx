/** The cabinets to choose from: a series, then a size. The search looks at the names and all sizes in every series. */
import { useEffect, useState, type ReactNode } from "react";
import { sideBySide, VIEW_NAME } from "../model/cabinet";
import { lookFor, seriesIn, type Series } from "../model/cabinetList";
import { ownPanel } from "../model/cabinetPanel";
import type { Cabinet, CabinetPictures } from "../model/types";
import { picturesOf } from "../store/cabinetStore";

const TYPES = [["", "All"], ["floor", "Floor"], ["wall", "Wall"], ["pole", "Pole"]] as const;
const key = ({ brand, series }: Pick<Cabinet, "brand" | "series">) => `${brand} ${series}`.toLowerCase();
const number = (model: string) => /\d.*/.exec(model)?.[0];

interface Props {
  cabinets: Cabinet[];
  chosen: Cabinet | null;
  onChoose: (c: Cabinet) => void;
  /** buttons at the end of a line, for admins */
  tools?: (c: Cabinet) => ReactNode;
}

export default function CabinetList({ cabinets, chosen, onChoose, tools }: Props) {
  const [type, setType] = useState<(typeof TYPES)[number][0]>("");
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(""); // the series that was clicked
  const searching = typed.trim() !== "", ofType = cabinets.filter((c) => !type || c.type === type);
  const groups = seriesIn(lookFor(typed, ofType));
  const group = groups.find((s) => key(s) === open) ?? groups.find((s) => chosen && key(s) === key(chosen)) ?? groups[0];
  const rows = searching ? groups.flatMap((s) => s.cabinets) : group?.cabinets ?? [];
  const shown = rows.find((c) => c.id === chosen?.id);

  function openSeries(s: Series) {
    setOpen(key(s));
    setTyped("");
    // another series keeps the number: from EX-13 to EY-13
    const like = chosen && s.cabinets.find((c) => number(c.model) === number(chosen.model));
    if (like) onChoose(like);
  }

  return (
    <div className="cab-list">
      <div className="cab-filter">
        <span className="seg" role="group" aria-label="Type">
          {TYPES.map(([t, name]) => <button key={t} type="button" aria-pressed={t === type} onClick={() => setType(t)}>{name}</button>)}
        </span>
        <input type="search" value={typed} placeholder="Search, for example 800" aria-label="Search the cabinets" onChange={(e) => setTyped(e.target.value)} />
      </div>
      {!rows.length ? (
        <p className="muted cab-none">{ofType.length ? `No cabinet matches “${typed.trim()}”.` : `No cabinets of this type in the list yet.${tools ? " You choose the type when you add a cabinet." : ""}`}</p>
      ) : (
        <>
          <div className="cab-series">
            {groups.map((s, i) => (
              <div key={key(s)}>
                {s.brand !== groups[i - 1]?.brand && <div className="band-name">{s.brand}</div>}
                <button type="button" aria-pressed={!searching && s === group} onClick={() => openSeries(s)}>
                  <strong>{s.series}</strong> <span>{s.cabinets.length} size{s.cabinets.length > 1 ? "s" : ""}</span>
                </button>
              </div>
            ))}
          </div>
          <div className="cab-sizes">
            <table>
              <thead><tr><th>Cabinet</th><th>Outside W × H × D</th><th>Panel W × H</th>{tools && <th />}</tr></thead>
              <tbody>
                {rows.map((c) => {
                  const panel = ownPanel(c);
                  return (
                    <tr key={c.id} className={c === shown ? "chosen" : ""} onClick={() => onChoose(c)}>
                      <td><button type="button" className="cab-name" aria-pressed={c === shown}>{c.model}</button></td>
                      <td>{c.width_mm} × {c.height_mm} × {c.depth_mm}</td>
                      <td>{panel.width_mm} × {panel.height_mm}</td>
                      {tools && <td className="cab-tools" onClick={(e) => e.stopPropagation()}>{tools(c)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="cab-preview">{shown ? <Preview key={shown.id} cabinet={shown} /> : <p className="muted small">Choose a cabinet to see it.</p>}</div>
        </>
      )}
    </div>
  );
}

function Preview({ cabinet }: { cabinet: Cabinet }) {
  const [pictures, setPictures] = useState<CabinetPictures | null | "loading">("loading");
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let here = true;
    void picturesOf(cabinet.id).then((p) => { if (here) setPictures(p); });
    return () => { here = false; };
  }, [cabinet.id, again]);

  const own = ownPanel(cabinet), { panel, body: { height_mm } } = cabinet.geometry, places = sideBySide(cabinet.geometry, height_mm / 8), last = places[places.length - 1];
  const top = Math.min(...places.map((p) => p.box.y_mm)), foot = Math.max(...places.map((p) => p.box.y_mm + p.box.height_mm));
  const letter = Math.max((last.x + last.box.x_mm + last.box.width_mm) / 24, (foot - top) / 18);
  const end = Math.max(...places.flatMap((p) => [p.x + p.box.x_mm + p.box.width_mm, p.x + p.body.width_mm / 2 + (VIEW_NAME[p.view].length * letter) / 3.4])); // a name can be wider than its view

  return (
    <>
      {pictures === "loading" ? <p className="muted small">Loading the drawing…</p> : !pictures ? (
        <p className="muted small">The drawing didn't load. <button type="button" className="link" onClick={() => { setPictures("loading"); setAgain(again + 1); }}>Try again</button></p>
      ) : (
        <svg viewBox={`${-letter / 2} ${top - letter / 2} ${end + letter} ${foot - top + 2.5 * letter}`} role="img" aria-label={`Drawing of ${cabinet.model}`}>
          {places.map(({ view, x, body: { width_mm: w, height_mm: h } }) => (
            <g key={view} transform={`translate(${x} 0)`}>
              {view === "inner" && <rect className="plate" x={panel.x_mm} y={panel.y_mm} width={panel.width_mm} height={panel.height_mm} />}
              <path d={pictures[view] ?? `M0 0h${w}v${h}h${-w}Z`} />
              <text x={w / 2} y={foot + 1.4 * letter} fontSize={letter} textAnchor="middle">{VIEW_NAME[view]}</text>
            </g>
          ))}
        </svg>
      )}
      <h4>{cabinet.brand} {cabinet.model}</h4>
      <p>Outside {cabinet.width_mm} × {cabinet.height_mm} × {cabinet.depth_mm} mm</p>
      <p>Panel {own.width_mm} × {own.height_mm} mm</p>
      {cabinet.geometry.steel_mm && <p>Steel {cabinet.geometry.steel_mm} mm</p>}
    </>
  );
}
