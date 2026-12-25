/**
 * Asked after a new plate size when a wire duct touches the edge that moves: should the ducts follow?
 * The plate changes only when one of the two answers is given.
 */
import type { LayoutModel } from "../model/types";
import Modal from "./Modal";

type Plate = LayoutModel["plate"];

interface Props {
  from: Plate;
  to: Plate;
  onAnswer: (ductsFollow: boolean) => void;
  onCancel: () => void;
}

const size = (p: Plate) => `${p.width_mm} × ${p.height_mm} mm`;

export default function PlateModal({ from, to, onAnswer, onCancel }: Props) {
  return (
    <Modal title="Should the wire ducts follow?" onClose={onCancel}>
      <p className="modal-note">
        The plate changes from {size(from)} to <strong>{size(to)}</strong>. The ducts at its edge can move with it, and
        the ones between them get longer or shorter. Parts stay where they are.
      </p>
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button type="button" className="ghost" onClick={() => onAnswer(false)}>Only the plate</button>
        <button type="button" data-focus onClick={() => onAnswer(true)}>Ducts follow</button>
      </div>
    </Modal>
  );
}
