/**
 * Asked after a new plate size when a wire duct touches the edge that moves: should the ducts follow?
 * The plate changes only when one of the two answers is given.
 */
import { useEffect } from "react";
import type { LayoutModel } from "../model/types";

type Plate = LayoutModel["plate"];

interface Props {
  from: Plate;
  to: Plate;
  onAnswer: (ductsFollow: boolean) => void;
  onCancel: () => void;
}

const size = (p: Plate) => `${p.width_mm} × ${p.height_mm} mm`;

export default function PlateModal({ from, to, onAnswer, onCancel }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="modal-overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="plate-q">
        <h3 id="plate-q">Should the wire ducts follow?</h3>
        <p className="modal-note">
          The plate changes from {size(from)} to <strong>{size(to)}</strong>. The ducts at its edge can move with it, and
          the ones between them get longer or shorter. Parts stay where they are.
        </p>
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="ghost" onClick={() => onAnswer(false)}>Only the plate</button>
          <button type="button" autoFocus onClick={() => onAnswer(true)}>Ducts follow</button>
        </div>
      </div>
    </div>
  );
}
