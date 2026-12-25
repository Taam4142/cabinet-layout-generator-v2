/**
 * BOM (Bill of Materials) dialog. The top table is the deterministic parts count
 * from the layout (model/bom.ts) — read-only. Below it, "manual BOM-only items"
 * (cabinet, name plates, lamp, fans, outlets) that aren't drawn on the plate but
 * belong on the sheet; those are editable and merge into the table + exports. All BOM
 * data is human-entered — nothing invented (CLAUDE.md §0/§5).
 */
import { useEffect, useMemo, useState } from "react";
import type { LayoutModel, Library, BomExtra } from "../model/types";
import { buildBom, itemNo } from "../model/bom";
import { downloadBomCsv, downloadBomPdf, downloadBomXlsx } from "../export/inBrowser";
import type { Paper } from "../render/page";
import NumberInput from "./NumberInput";
import TextInput from "./TextInput";

const dash = (s: string) => (s && s.trim() ? s : "-");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

interface Props {
  model: LayoutModel;
  library: Library;
  extras: BomExtra[];
  paper: Paper;
  onChangeExtras: (change: (extras: BomExtra[]) => BomExtra[]) => void;
  onClose: () => void;
}

export default function BomModal({ model, library, extras, paper, onChangeExtras, onClose }: Props) {
  const bom = useMemo(() => buildBom(model, library), [model, library]);
  const [busy, setBusy] = useState(""); // what is being made

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const addExtra = () =>
    onChangeExtras((all) => [...all, { id: uid(), item_no: "", description: "", manufacturer: "", model: "", qty: 1 }]);
  const patchExtra = (id: string, p: Partial<BomExtra>) =>
    onChangeExtras((all) => all.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const removeExtra = (id: string) => onChangeExtras((all) => all.filter((x) => x.id !== id));

  const download = async (what: string, make: () => void | Promise<void>) => {
    setBusy(what);
    try {
      await make();
    } catch (e) {
      alert(`BOM ${what} failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy("");
    }
  };
  const blocked = bom.rows.length === 0 || busy !== "";

  return (
    <div className="modal-overlay">
      <div className="modal bom-modal">
        <h3>Bill of Materials</h3>

        {bom.rows.length === 0 ? (
          <p className="bom-empty">Nothing yet — place equipment on the plate, or add a manual item below.</p>
        ) : (
          <table className="bom-table">
            <thead>
              <tr>
                <th>Item No.</th><th>Description</th><th>Manufacturer</th><th>Model</th><th className="num">Qty</th>
              </tr>
            </thead>
            <tbody>
              {bom.rows.map((r) => (
                <tr key={r.key} className={r.missing ? "missing" : undefined}>
                  <td className="bom-itemno">{itemNo(r)}</td>
                  <td>
                    {dash(r.description)}
                    {r.confirm && <span className="bom-est" title="Unconfirmed size estimate — verify against datasheet"> *</span>}
                  </td>
                  <td>{dash(r.manufacturer)}</td>
                  <td>{dash(r.model)}</td>
                  <td className="num">{r.qty}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={4}>Total parts</td><td className="num">{bom.totalParts}</td></tr>
            </tfoot>
          </table>
        )}

        <p className="bom-fields-head">
          Manual BOM-only items <span>(not on the plate — cabinet, name plates, lamp, fans, outlets)</span>
        </p>
        <table className="bom-table bom-extras-table">
          <thead>
            <tr>
              <th>Item No.</th><th>Description</th><th>Manufacturer</th><th>Model</th><th className="num">Qty</th><th />
            </tr>
          </thead>
          <tbody>
            {extras.map((x, i) => (
              <tr key={x.id}>
                <td><TextInput aria-label={`Item no., line ${i + 1}`} value={x.item_no} placeholder="1 / FAN01" onCommit={(v) => patchExtra(x.id, { item_no: v })} /></td>
                <td><TextInput aria-label={`Description, line ${i + 1}`} value={x.description} placeholder="e.g. RTU CABINET STEEL SHEET…" onCommit={(v) => patchExtra(x.id, { description: v })} /></td>
                <td><TextInput aria-label={`Manufacturer, line ${i + 1}`} value={x.manufacturer} placeholder="LOCAL" onCommit={(v) => patchExtra(x.id, { manufacturer: v })} /></td>
                <td><TextInput aria-label={`Model, line ${i + 1}`} value={x.model} onCommit={(v) => patchExtra(x.id, { model: v })} /></td>
                <td className="num"><NumberInput aria-label={`Quantity, line ${i + 1}`} min={0} value={x.qty} onCommit={(v) => patchExtra(x.id, { qty: Math.max(0, v) })} /></td>
                <td><button type="button" className="lib-mini" title="Remove" onClick={() => removeExtra(x.id)}>✕</button></td>
              </tr>
            ))}
            {extras.length === 0 && (
              <tr><td colSpan={6} className="bom-empty">None yet — add the cabinet, name plates, fans, etc.</td></tr>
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
          Device rows are counted from the plate. "-" = not entered (fill it in on the part). * = unconfirmed
          size estimate — verify against the datasheet before ordering.
        </p>

        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>Close</button>
          <button type="button" className="ghost" disabled={blocked} title="For other programs. Excel would turn 1-12 into a date."
            onClick={() => void download("CSV", () => downloadBomCsv(model, library))}>CSV</button>
          <button type="button" className="ghost" disabled={blocked}
            onClick={() => void download("Excel file", () => downloadBomXlsx(model, library))}>Excel</button>
          <button type="button" disabled={blocked} onClick={() => void download("PDF", () => downloadBomPdf(model, library, paper))}>
            {busy === "PDF" ? "Making PDF…" : `PDF sheet (${paper})`}
          </button>
        </div>
      </div>
    </div>
  );
}
