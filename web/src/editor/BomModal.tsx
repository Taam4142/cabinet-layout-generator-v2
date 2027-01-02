/**
 * BOM (Bill of Materials) dialog. The top table is the deterministic parts count
 * from the layout (model/bom.ts): first the cabinet with all that is on it, then the panel. What the app
 * can't know about the cabinet's parts, the wire ducts and the DIN rails, for example who makes them, people type right there.
 * The lengths of ducts and rails, and how to cut them, stand here and in no file: they are for checking. Below it,
 * "manual BOM-only items" (outlets, cables…) that aren't in the drawing but belong on the sheet. All BOM
 * data is human-entered — nothing invented (CLAUDE.md §0/§5).
 */
import { Fragment, useEffect, useMemo, useState } from "react";
import type { LayoutModel, Library, BomExtra, BomText } from "../model/types";
import { buildBom, itemNo, type BomRow } from "../model/bom";
import { dropTyped, keepBoth, offersFor, takeOffers, takeWords, typedTwice, typeInBom, type BomField, type Twice } from "../model/cabinetBom";
import { missingOptions } from "../model/cabinetOptions";
import { piecesInWords, planInWords, spareMm } from "../model/cutting";
import { addRails, rowsWithoutRail } from "../model/rails";
import { stockLines, type StockLine } from "../model/stock";
import { downloadBomCsv, downloadBomPdf, downloadBomXlsx } from "../export/inBrowser";
import { why } from "../lib/why";
import type { Paper } from "../render/page";
import { typedBefore } from "../store/bomWordsStore";
import { usePictures } from "../store/usePictures";
import Modal from "./Modal";
import NumberInput from "./NumberInput";
import type { SetModel } from "./PropertiesPanel";
import TextInput from "./TextInput";

const dash = (s: string) => (s && s.trim() ? s : "-");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

interface Props {
  /** With its cabinet only if that is counted. */
  model: LayoutModel;
  library: Library;
  paper: Paper;
  set: SetModel;
  onClose: () => void;
}

const GROUPS: Record<BomRow["group"], string> = { cabinet: "Cabinet and doors", panel: "Panel", typed: "Typed by hand" };

export default function BomModal({ model, library, paper, set, onClose }: Props) {
  const bom = useMemo(() => buildBom(model, library), [model, library]);
  const { cabinet, bom_extras: extras = [] } = model, twice = useMemo(() => typedTwice(model, bom.rows), [model, bom]);
  const [pictures] = usePictures(cabinet && (cabinet.lock || cabinet.master_key || cabinet.lamp) ? cabinet.drawing.id : undefined);
  const notDrawn = cabinet && pictures ? missingOptions({ ...cabinet, side: undefined }, pictures) : [];
  const [before, setBefore] = useState<Record<string, BomText>[]>([]); // typed in other layouts; no answer = nothing to offer
  const boxes = bom.rows.some((r) => r.fields?.length); // lines to type in
  useEffect(() => { if (boxes) void typedBefore().then((b) => { if (b) setBefore(b); }); }, [boxes]);
  const offers = useMemo(() => offersFor(model, bom.rows, before), [model, bom, before]);
  const noRail = useMemo(() => rowsWithoutRail(model, library), [model, library]);
  const cuts = useMemo(() => new Map(stockLines(model).map((l) => [`stock:${l.key}`, l])), [model]);
  const [filled, setFilled] = useState<readonly string[]>([]); // rows that got them: somebody should look at these
  const [busy, setBusy] = useState(""); // what is being made
  const [problem, setProblem] = useState("");

  const onChangeExtras = (change: (all: BomExtra[]) => BomExtra[]) => set((m) => ({ ...m, bom_extras: change(m.bom_extras ?? []) }));
  const addExtra = () =>
    onChangeExtras((all) => [...all, { id: uid(), item_no: "", description: "", manufacturer: "", model: "", qty: 1 }]);
  const patchExtra = (id: string, p: Partial<BomExtra>) =>
    onChangeExtras((all) => all.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const removeExtra = (id: string) => onChangeExtras((all) => all.filter((x) => x.id !== id));
  const type = (row: BomRow, change: BomText) => set((m) => typeInBom(m, row, change));

  const download = async (what: string, make: () => void | Promise<void>) => {
    setBusy(what);
    setProblem("");
    try {
      await make();
    } catch (e) {
      setProblem(`The ${what} was not made. ${why(e)}`);
    } finally {
      setBusy("");
    }
  };
  const blocked = bom.rows.length === 0 || busy !== "";

  return (
    <Modal title="Bill of Materials" className="bom-modal" onClose={onClose} problem={problem}
      actions={<>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
        <button type="button" className="ghost" disabled={blocked} title="For other programs. Excel would turn 1-12 into a date."
          onClick={() => void download("CSV", () => downloadBomCsv(model, library))}>CSV</button>
        <button type="button" className="ghost" disabled={blocked}
          onClick={() => void download("Excel file", () => downloadBomXlsx(model, library))}>Excel</button>
        <button type="button" disabled={blocked} onClick={() => void download("PDF", () => downloadBomPdf(model, library, paper))}>
          {busy === "PDF" ? "Making PDF…" : `PDF sheet (${paper})`}
        </button>
      </>}>
      {twice.length > 0 && (
        <TwiceBox twice={twice} onTake={(t) => set((m) => takeWords(m, t))} onRemove={(id) => set((m) => dropTyped(m, id))} onKeep={(id) => set((m) => keepBoth(m, id))} />
      )}
      {offers.length > 0 && (
        <div className="bom-offer">
          <span>{offers.length === 1 ? "One of these lines has" : `${offers.length} of these lines have`} words in your team's other projects, for example {offers[0].row.description}: <b>{Object.values(offers[0].words).join(", ")}</b></span>
          <button type="button" onClick={() => { setFilled(offers.map((o) => o.row.key)); set((m) => takeOffers(m, offers)); }}>Fill {offers.length === 1 ? "it" : "them"} in</button>
        </div>
      )}
      {filled.length > 0 && !offers.length && <p className="bom-filled" role="status">The blue {filled.length === 1 ? "line has its" : "lines have their"} words from other projects. Look if they are right for this one.</p>}
      {noRail > 0 && (
        <div className="bom-offer no-rail">
          <span>{noRail === 1 ? "1 row of parts has no DIN rail" : `${noRail} rows of parts have no DIN rail`}, so {noRail === 1 ? "it is" : "they are"} not in the list.</span>
          <button type="button" onClick={() => set((m) => addRails(m, library))}>Add {noRail === 1 ? "the rail" : "the rails"}</button>
        </div>
      )}
      {bom.rows.length === 0 ? (
        <p className="bom-empty">Nothing yet — place equipment on the plate, or add a manual item below.</p>
      ) : (
        <table className={`bom-table${boxes ? " boxes" : ""}`}>
          <thead>
            <tr>
              <th>Item No.</th><th>Description</th><th>Manufacturer</th><th>Model</th><th className="num">Qty</th>
            </tr>
          </thead>
          {(Object.keys(GROUPS) as BomRow["group"][]).map((group) => {
            const rows = bom.rows.filter((r) => r.group === group);
            return rows.length > 0 && (
              <tbody key={group}>
                {cabinet && <tr className="bom-group"><th colSpan={5} scope="rowgroup">{GROUPS[group]}</th></tr>}
                {rows.map((r) => {
                  const cut = cuts.get(r.key);
                  return (
                    <Fragment key={r.key}>
                      <Row row={r} filled={filled.includes(r.key)} onType={(change) => type(r, change)} />
                      {cut && <Lengths {...cut} />}
                    </Fragment>
                  );
                })}
              </tbody>
            );
          })}
          <tfoot>
            <tr><td colSpan={4}>Total parts</td><td className="num">{bom.totalParts}</td></tr>
          </tfoot>
        </table>
      )}
      {notDrawn.length > 0 && <p className="bom-missing">In the list, but not in the drawing: {notDrawn.join(" ")}</p>}

      <p className="bom-fields-head">
        Manual BOM-only items <span>{cabinet ? "(what is not in the drawing — outlets, cables…)" : "(not on the plate — cabinet, name plates, lamp, fans, outlets)"}</span>
      </p>
      <table className={`bom-table bom-extras-table${boxes ? " boxes" : ""}`}>
        <thead>
          <tr>
            <th>Item No.</th><th>Description</th><th>Manufacturer</th><th>Model</th><th className="num">Qty</th><th />
          </tr>
        </thead>
        <tbody>
          {extras.map((x, i) => (
            <tr key={x.id}>
              <td data-label="Item No."><TextInput aria-label={`Item no., line ${i + 1}`} value={x.item_no} placeholder="1 / FAN01" onCommit={(v) => patchExtra(x.id, { item_no: v })} /></td>
              <td data-label="Description"><TextInput aria-label={`Description, line ${i + 1}`} value={x.description} placeholder="e.g. RTU CABINET STEEL SHEET…" onCommit={(v) => patchExtra(x.id, { description: v })} /></td>
              <td data-label="Manufacturer"><TextInput aria-label={`Manufacturer, line ${i + 1}`} value={x.manufacturer} placeholder="LOCAL" onCommit={(v) => patchExtra(x.id, { manufacturer: v })} /></td>
              <td data-label="Model"><TextInput aria-label={`Model, line ${i + 1}`} value={x.model} onCommit={(v) => patchExtra(x.id, { model: v })} /></td>
              <td className="num" data-label="Qty"><NumberInput aria-label={`Quantity, line ${i + 1}`} min={0} value={x.qty} onCommit={(v) => patchExtra(x.id, { qty: Math.max(0, v) })} /></td>
              <td><button type="button" className="lib-mini" title="Remove" aria-label={`Remove line ${i + 1}`} onClick={() => removeExtra(x.id)}>✕</button></td>
            </tr>
          ))}
          {extras.length === 0 && (
            <tr><td colSpan={6} className="bom-empty">{cabinet ? "None yet." : "None yet — add the cabinet, name plates, fans, etc."}</td></tr>
          )}
        </tbody>
      </table>
      <button type="button" className="ghost bom-add" onClick={addExtra}>+ Add BOM-only item</button>

      {bom.rows.some((r) => r.missing) && (
        <p className="bom-missing">
          A part in red is missing from the library, so nobody can order it. Its red box on the drawing shows where it is.
        </p>
      )}
      <p className="bom-note">
        {cabinet ? "The app counts what is in the tab Cabinet and on the panel. " : "The app counts what is on the plate. "}
        {boxes && "In the boxes you can type your own words, for this project. An empty box gets the text of the app back. "}
        {cuts.size > 0 && `The blue lengths are only in this window, not in the files and not on the share link. In each duct and each rail that is cut, ${spareMm(2)} mm stay free with two pieces and ${spareMm(3)} mm with more. `}
        "-" = not entered (fill it in on the part). * = unconfirmed
        size estimate — verify against the datasheet before ordering.
      </p>
    </Modal>
  );
}

const LABEL: Record<BomField, string> = { item_no: "Item no.", description: "Description", manufacturer: "Manufacturer", model: "Model" };

/** One line of the list. Where the app has no other place for a text, it is a box to type in. */
function Row({ row: r, filled, onType }: { row: BomRow; filled: boolean; onType: (change: BomText) => void }) {
  const box = (field: BomField) => r.fields?.includes(field), label = (field: BomField) => (box(field) ? LABEL[field] : undefined); // on a phone it stands above the box
  const cell = (field: BomField, text: string) => (box(field)
    ? <TextInput aria-label={`${LABEL[field]}: ${r.usual?.description}`} title={text} value={text} placeholder="-" onCommit={(v) => onType({ [field]: v })} />
    : dash(text));
  return (
    <tr className={r.missing ? "missing" : filled ? "filled" : undefined}>
      <td className="bom-itemno" data-label={label("item_no")}>{cell("item_no", r.tags.length ? itemNo(r) : "")}</td>
      <td data-label={label("description")}>
        {cell("description", r.description)}
        {r.confirm && <span className="bom-est" title="Unconfirmed size estimate — verify against datasheet"> *</span>}
      </td>
      <td data-label={label("manufacturer")}>{cell("manufacturer", r.manufacturer)}</td>
      <td data-label={label("model")}>{cell("model", r.model)}</td>
      <td className="num">{r.qty}</td>
    </tr>
  );
}

/** How long the pieces are and how to cut them, under the line. In no file. */
function Lengths({ unit, cut }: StockLine) {
  const m = unit / 1000, n = cut.pieces.length;
  return (
    <tr className="bom-cut">
      <td />
      <td colSpan={4}>
        <b>{n === 1 ? "1 piece" : `${n} pieces`}:</b> {piecesInWords(cut)}
        <ol>{planInWords(cut, unit).map((text) => <li key={text}>{text}</li>)}</ol>
        {cut.tooLong.length > 0 && <p className="bom-joint">Longer than {m} m, so it needs a joint: {piecesInWords({ ...cut, pieces: cut.tooLong })}</p>}
      </td>
    </tr>
  );
}

const inShort = (text: string) => (text.length > 60 ? `${text.slice(0, 58).trimEnd()}…` : text);

/** Lines that somebody typed by hand, before the app could count them. Nothing goes away without a click. */
function TwiceBox({ twice, onTake, onRemove, onKeep }: { twice: Twice[]; onTake: (t: Twice) => void; onRemove: (id: string) => void; onKeep: (id: string) => void }) {
  return (
    <div className="bom-twice" role="group" aria-label="Maybe counted twice">
      <p><strong>{twice.length === 1 ? "1 line may be counted twice." : `${twice.length} lines may be counted twice.`}</strong> You typed {twice.length === 1 ? "it" : "them"} by hand, and the app counts {twice.length === 1 ? "it" : "them"} now.</p>
      <ul>
        {twice.map(({ extra, row }) => {
          const typed = inShort([extra.item_no, extra.description].filter((t) => t.trim()).join(" ") || extra.model), name = `“${typed}”`;
          return (
            <li key={extra.id}>
              <span>You: {name} × {extra.qty}<br />App: “{inShort(row.description.startsWith(itemNo(row)) || itemNo(row) === "-" ? row.description : `${itemNo(row)} ${row.description}`)}” × {row.qty}</span>
              <span className="bom-twice-do">
                {!!row.fields?.length && <button type="button" title="Your line goes, and its words stand in the line that the app counts" aria-label={`Use my words of ${name}`} onClick={() => onTake({ extra, row })}>Use my words</button>}
                <button type="button" title="Your line goes" aria-label={`Remove my line ${name}`} onClick={() => onRemove(extra.id)}>Remove mine</button>
                <button type="button" title="They are two different things" aria-label={`Keep both: ${name}`} onClick={() => onKeep(extra.id)}>Keep both</button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
