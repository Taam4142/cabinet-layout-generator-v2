/** A new project: its name and its cabinet. */
import { useEffect, useState } from "react";
import { nameInUse } from "../store/projectStore";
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
  const [used, setUsed] = useState(""); // this one is there already
  useEffect(() => {
    let here = true;
    const t = setTimeout(() => { void nameInUse(name).then((yes) => { if (here && yes) setUsed(name); }); }, 400);
    return () => { here = false; clearTimeout(t); };
  }, [name]);
  return (
    <CabinetsModal title="New project" userId={userId} isAdmin={isAdmin} svc={svc} onClose={onClose} choose={(cabinet) => ({
      above: (
        <>
          <label className="new-name"><span>Project name</span>
            <input data-focus type="text" value={name} placeholder="Untitled" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (cabinet) onStart(name, cabinet);
              else e.currentTarget.closest("dialog")?.querySelector<HTMLInputElement>("input[type=search]")?.focus(); // the next step
            }} />
          </label>
          {!!name.trim() && used === name && <p className="name-used" role="status">There is a project with this name already. Another name makes it easier to find.</p>}
        </>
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
