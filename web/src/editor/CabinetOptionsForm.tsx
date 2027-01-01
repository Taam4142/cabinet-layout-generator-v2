/**
 * What a project chooses for its cabinet: side of the lock, handle, master key lock, limit switch, lamp. It stands beside the
 * drawing of the cabinet, so people see each choice at once, and each is one Undo step. What this cabinet can't have is grey,
 * with the reason.
 */
import { useState, type ReactNode } from "react";
import { optionFacts } from "../model/cabinetOptions";
import { KEY, LEVER, PLATE } from "../model/cabinetSymbols";
import { refusal } from "../model/numberRule";
import type { CabinetOptions, CabinetPictures, LayoutCabinet } from "../model/types";
import NumberInput from "./NumberInput";

interface Props {
  cabinet: LayoutCabinet;
  /** undefined = on the way, null = no answer. Nothing can be chosen without them. */
  pictures: CabinetPictures | null | undefined;
  /** undefined takes a choice away. `again`: a held arrow key goes on, it is the same Undo step. */
  onChoose: (change: CabinetOptions, again?: boolean) => void;
}

export default function CabinetOptionsForm({ cabinet, pictures, onChoose }: Props) {
  const high = cabinet.drawing.geometry.body.height_mm, facts = pictures ? optionFacts(cabinet, pictures) : null;
  const { side, lock, handle_y_mm, master_key, limit_switch, lamp } = cabinet, not = facts?.problems ?? {}, off = !facts;
  const turned = facts?.side && side && side !== facts.side && !not.side;

  return (
    <div className="options-form">
      <Choice label="Side of the lock" why={not.side ?? (turned && `The doors open the other way, their hinges are on the ${side === "left" ? "right" : "left"}.`)}
        missing={!!side && !!not.side && side !== facts?.side && "It is on the side where the maker drew it."}>
        <select disabled={off || !!not.side} value={(!not.side && side) || (facts?.side ?? "")} onChange={(e) => onChoose({ side: e.target.value === facts?.side ? undefined : e.target.value as "left" | "right" })}>
          {!facts?.side && <option value="">{off ? "" : "In the middle"}</option>}
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
      </Choice>
      <Choice label="Lock" why={not.lock} missing={!!lock && !!not.lock && "The handle is not drawn."}>
        <select disabled={off || (!!not.lock && !lock)} value={lock ?? ""} onChange={(e) => onChoose(e.target.value ? { lock: "handle" } : { lock: undefined, handle_y_mm: undefined })}>
          <option value="">As the maker drew it</option>
          <option value="handle" disabled={!!not.lock}>Handle</option>
        </select>
      </Choice>
      {lock && facts?.handle_y != null && (
        <Height label="Its height from the top (mm)" value={facts.handle_y} up={PLATE} down={LEVER} high={high} onChange={(y, again) => onChoose({ handle_y_mm: y }, again)}
          back={handle_y_mm !== undefined && <button type="button" className="link" onClick={() => onChoose({ handle_y_mm: undefined })}>Half height</button>} />
      )}
      <Choice label="Master key lock" why={not.master_key} missing={!!master_key && !!not.master_key && "It is not drawn."}>
        <input type="checkbox" disabled={off || (!!not.master_key && !master_key)} checked={!!master_key} onChange={(e) => onChoose({ master_key: e.target.checked ? "below" : undefined })} />
      </Choice>
      {master_key && facts && !not.master_key && (
        <>
          <Choice sub label="Its place" missing={facts.keyOnHandle && "It lies on the handle."}>
            <select value={typeof master_key === "number" ? "own" : facts.hasHandle ? master_key : "below"}
              onChange={(e) => onChoose({ master_key: e.target.value === "own" ? facts.key_y ?? high / 2 : e.target.value as "below" | "above" })}>
              {facts.hasHandle ? <><option value="below">Below the handle</option><option value="above">Above the handle</option></> : <option value="below">Half height</option>}
              <option value="own">Own height</option>
            </select>
          </Choice>
          {typeof master_key === "number" && <Height label="Its height from the top (mm)" value={master_key} up={KEY} down={KEY} high={high} onChange={(y, again) => onChoose({ master_key: y }, again)} />}
        </>
      )}
      <Choice label="Limit switch">
        <input type="checkbox" disabled={off} checked={!!limit_switch} onChange={(e) => onChoose({ limit_switch: e.target.checked || undefined })} />
      </Choice>
      <Choice label={facts?.lamp ? `${facts.lamp.name}, ${facts.lamp.length} mm, ${facts.lamp.watt} W` : "LED lamp"} missing={!!lamp && !!not.lamp && "It is not drawn."}
        why={not.lamp ?? (lamp && "The width decides: LED T8 from 630 mm on, LED T5 below.")}>
        <input type="checkbox" disabled={off || (!!not.lamp && !lamp)} checked={!!lamp} onChange={(e) => onChoose({ lamp: e.target.checked || undefined })} />
      </Choice>
    </div>
  );
}

/** One choice, and under it what there is to say about it. `missing` = something is not as the project wants it. */
function Choice({ label, why, missing, sub, children }: { label: string; why?: string | false | null; missing?: string | false; sub?: boolean; children: ReactNode }) {
  return (
    <>
      <label className={`prow${sub ? " sub" : ""}`}><span className="plabel">{label}</span><span className="pval">{children}</span></label>
      {(missing || why) && <p className={missing ? "why missing" : "why"}>{[missing, why].filter(Boolean).join(" ")}</p>}
    </>
  );
}

/** A height that must keep the symbol on the door: it reaches `up` and `down` from there. */
function Height({ label, value, up, down, high, onChange, back }: {
  label: string; value: number; up: number; down: number; high: number; onChange: (y: number, again: boolean) => void; back?: ReactNode;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const use = (y: number, again: boolean) => {
    const why = refusal(y, { min: Math.ceil(up), max: Math.floor(high - down) });
    setRefused(why && `${why} It stays ${value}.`);
    if (!why) onChange(y, again);
  };
  return (
    <>
      <div className="prow sub"><span className="plabel">{label}</span><span className="pval"><NumberInput aria-label={label} step={5} value={value} onInput={() => setRefused(null)} onCommit={use} /></span></div>
      {back && <p className="why back">{back}</p>}
      {refused && <p className="refused" role="alert">{refused}</p>}
    </>
  );
}
