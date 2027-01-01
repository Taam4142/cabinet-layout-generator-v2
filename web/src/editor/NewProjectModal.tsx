/** A new project: its name and its cabinet. */
import { useState } from "react";
import type { Cabinet } from "../model/types";
import CabinetsModal from "./CabinetsModal";

interface Props {
  userId: string;
  isAdmin: boolean;
  svc: "checking" | "online" | "offline";
  onStart: (name: string, cabinet: Cabinet | null) => void;
  onClose: () => void;
}

export default function NewProjectModal({ userId, isAdmin, svc, onStart, onClose }: Props) {
  const [name, setName] = useState("");
  return (
    <CabinetsModal title="New project" userId={userId} isAdmin={isAdmin} svc={svc} onClose={onClose} choose={(cabinet) => ({
      above: (
        <label className="new-name"><span>Project name</span>
          <input data-focus type="text" value={name} placeholder="Untitled" onChange={(e) => setName(e.target.value)} />
        </label>
      ),
      buttons: (
        <>
          <button type="button" className="ghost" onClick={() => onStart(name, null)}>Start without a cabinet</button>
          <button type="button" disabled={!cabinet} onClick={() => onStart(name, cabinet)}>{cabinet ? `Use ${cabinet.model}` : "Use this cabinet"}</button>
        </>
      ),
    })} />
  );
}
