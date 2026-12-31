/** What a project chooses for its cabinet: side, locks, limit switch, lamp. The picture shows it at once, and nothing counts before "Use this". */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import NoAnswer from "../lib/NoAnswer";
import { optionFacts } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import { KEY, LEVER, PLATE } from "../model/cabinetSymbols";
import { refusal } from "../model/numberRule";
import type { CabinetOptions, CabinetPictures, Library } from "../model/types";
import { cabinetSvgs } from "../render/cabinetPages";
import { svgUrl } from "../render/embedSvg";
import { picturesOf } from "../store/cabinetStore";
import Modal from "./Modal";
import NumberInput from "./NumberInput";

interface Props {
  model: InCabinet;
  library: Library;
  onUse: (options: CabinetOptions) => void;
  onClose: () => void;
}

export default function CabinetOptionsModal({ model, library, onUse, onClose }: Props) {
  const { drawing, ...before } = model.cabinet, high = drawing.geometry.body.height_mm;
  const [options, setOptions] = useState<CabinetOptions>(before);
  const [pictures, setPictures] = useState<CabinetPictures | null>(); // undefined = on the way, null = no answer
  const load = useCallback(() => picturesOf(drawing.id).then(setPictures), [drawing.id]);
  useEffect(() => { void load(); }, [load]);

  const cabinet = useMemo(() => ({ drawing, ...options }), [drawing, options]);
  const facts = useMemo(() => (pictures ? optionFacts(cabinet, pictures) : null), [cabinet, pictures]);
  const picture = useMemo(() => (pictures ? svgUrl(cabinetSvgs({ ...model, cabinet }, library, pictures)[0]) : null), [model, library, cabinet, pictures]);

  /** undefined takes a choice away: nothing of it is left in the project. */
  const put = (change: CabinetOptions) => setOptions((o) => Object.fromEntries(Object.entries({ ...o, ...change }).filter(([, v]) => v !== undefined)));
  const { side, lock, handle_y_mm, master_key, limit_switch, lamp } = options, not = facts?.problems ?? {}, off = !facts;
  const same = JSON.stringify(Object.entries(options).sort()) === JSON.stringify(Object.entries(before).sort());
  const turned = facts?.side && side && side !== facts.side && !not.side;

  return (
    <Modal title={`Options of ${drawing.model}`} className="options-modal" onClose={onClose} actions={<>
      <button type="button" className="ghost" onClick={onClose}>Cancel</button>
      <button type="button" data-focus disabled={off || same} onClick={() => onUse(options)}>Use this</button>
    </>}>
      <div className="options">
        <div className="options-picture">
          {picture ? <img src={picture} alt="The cabinet with these options" /> : pictures === undefined && <span>Loading the drawing of the cabinet…</span>}
          {pictures === null && <NoAnswer onRetry={load}>The drawing of the cabinet didn't load.</NoAnswer>}
        </div>
        <div className="options-form">
          <Choice label="Side of the lock" why={not.side ?? (turned && `The doors open the other way, their hinges are on the ${side === "left" ? "right" : "left"}.`)}>
            <select disabled={off || !!not.side} value={(!not.side && side) || (facts?.side ?? "")} onChange={(e) => put({ side: e.target.value === facts?.side ? undefined : e.target.value as "left" | "right" })}>
              {!facts?.side && <option value="">{off ? "" : "In the middle"}</option>}
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </Choice>
          <Choice label="Lock" why={not.lock}>
            <select disabled={off || (!!not.lock && !lock)} value={lock ?? ""} onChange={(e) => put(e.target.value ? { lock: "handle" } : { lock: undefined, handle_y_mm: undefined })}>
              <option value="">As the maker drew it</option>
              <option value="handle" disabled={!!not.lock}>Handle</option>
            </select>
          </Choice>
          {lock && facts?.handle_y != null && (
            <Height label="Its height from the top (mm)" value={facts.handle_y} up={PLATE} down={LEVER} high={high} onChange={(y) => put({ handle_y_mm: y })}
              back={handle_y_mm !== undefined && <button type="button" className="link" onClick={() => put({ handle_y_mm: undefined })}>Half height</button>} />
          )}
          <Choice label="Master key lock" why={not.master_key}>
            <input type="checkbox" disabled={off || (!!not.master_key && !master_key)} checked={!!master_key} onChange={(e) => put({ master_key: e.target.checked ? "below" : undefined })} />
          </Choice>
          {master_key && facts && !not.master_key && (
            <>
              <Choice sub label="Its place" why={facts.keyOnHandle && "It lies on the handle."}>
                <select value={typeof master_key === "number" ? "own" : facts.hasHandle ? master_key : "below"}
                  onChange={(e) => put({ master_key: e.target.value === "own" ? facts.key_y ?? high / 2 : e.target.value as "below" | "above" })}>
                  {facts.hasHandle ? <><option value="below">Below the handle</option><option value="above">Above the handle</option></> : <option value="below">Half height</option>}
                  <option value="own">Own height</option>
                </select>
              </Choice>
              {typeof master_key === "number" && <Height label="Its height from the top (mm)" value={master_key} up={KEY} down={KEY} high={high} onChange={(y) => put({ master_key: y })} />}
            </>
          )}
          <Choice label="Limit switch" why={limit_switch && facts && `At the top, ${facts.side ? "on the side of the lock" : "in the middle"}.`}>
            <input type="checkbox" disabled={off} checked={!!limit_switch} onChange={(e) => put({ limit_switch: e.target.checked || undefined })} />
          </Choice>
          <Choice label={facts?.lamp ? `${facts.lamp.name}, ${facts.lamp.length} mm, ${facts.lamp.watt} W` : "LED lamp"} why={not.lamp ?? (lamp && "At the top, in the middle. LED T8 from 630 mm width, LED T5 below.")}>
            <input type="checkbox" disabled={off || (!!not.lamp && !lamp)} checked={!!lamp} onChange={(e) => put({ lamp: e.target.checked || undefined })} />
          </Choice>
        </div>
      </div>
    </Modal>
  );
}

/** One choice, and under it what there is to say about it. */
function Choice({ label, why, sub, children }: { label: string; why?: string | false | null; sub?: boolean; children: ReactNode }) {
  return (
    <>
      <label className={`prow${sub ? " sub" : ""}`}><span className="plabel">{label}</span><span className="pval">{children}</span></label>
      {why && <p className="why">{why}</p>}
    </>
  );
}

/** A height that must keep the symbol on the door: it reaches `up` and `down` from there. */
function Height({ label, value, up, down, high, onChange, back }: { label: string; value: number; up: number; down: number; high: number; onChange: (y: number) => void; back?: ReactNode }) {
  const [refused, setRefused] = useState<string | null>(null);
  const use = (y: number) => {
    const why = refusal(y, { min: Math.ceil(up), max: Math.floor(high - down) });
    setRefused(why && `${why} It stays ${value}.`);
    if (!why) onChange(y);
  };
  return (
    <>
      <div className="prow sub"><span className="plabel">{label}</span><span className="pval">{back}<NumberInput aria-label={label} step={5} value={value} onInput={() => setRefused(null)} onCommit={use} /></span></div>
      {refused && <p className="refused" role="alert">{refused}</p>}
    </>
  );
}
