/** The cabinets of the team. Everybody chooses one here for a layout (`choose`: NewProjectModal, ChooseCabinetModal), and admins also add,
 *  edit and delete them. A layout that uses one keeps it, whatever happens here. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import NoAnswer from "../lib/NoAnswer";
import { reopen } from "../model/cabinetEntry";
import type { Cabinet } from "../model/types";
import { hideCabinet, listCabinets, picturesOf } from "../store/cabinetStore";
import AddCabinetsModal from "./AddCabinetsModal";
import CabinetList from "./CabinetList";
import CheckCabinetModal from "./CheckCabinetModal";
import Modal from "./Modal";

interface Props {
  userId: string;
  /** What is in the list counts for everybody, like the shared parts: so only admins change it. */
  isAdmin: boolean;
  svc: "checking" | "online" | "offline";
  onClose: () => void;
  title?: string;
  /** What stands around the list, and the buttons. `chosen`: null = none yet. `list`: null = not here yet. */
  choose?: (chosen: Cabinet | null, list: readonly Cabinet[] | null) => { above?: ReactNode; below?: ReactNode; buttons: ReactNode };
  /** the one that is chosen at the start */
  start?: Cabinet;
}

export default function CabinetsModal({ userId, isAdmin, svc, onClose, title = "Cabinets", choose, start }: Props) {
  const [list, setList] = useState<Cabinet[] | null>(null); // null = not here yet
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<Cabinet | null>(start ?? null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ old: Cabinet; opened: NonNullable<ReturnType<typeof reopen>> } | null>(null);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");

  const load = useCallback(() => listCabinets().then((now) => {
    if (now) setList(now);
    setFailed(!now);
  }), []);
  useEffect(() => { void load(); }, [load]);

  function saved(c: Cabinet, replaced: Cabinet | null) {
    setList((all) => [c, ...(all ?? []).filter((o) => o.id !== replaced?.id && o.id !== c.id)]);
    setChosen(c);
  }
  async function edit(old: Cabinet) {
    setBusy(old.id);
    setProblem("");
    const pictures = await picturesOf(old.id), opened = pictures && reopen(old, pictures);
    setBusy("");
    if (opened) setEditing({ old, opened });
    else setProblem(pictures ? `The drawing of "${old.model}" can't be changed here. Add it again from its DXF file.` : `The drawing of "${old.model}" didn't load. Try again.`);
  }
  async function remove(c: Cabinet) {
    if (!window.confirm(`Delete "${c.model}" from the list?\n\nProjects that use it keep it.`)) return;
    setBusy(c.id);
    setProblem("");
    const gone = await hideCabinet(c.id);
    setBusy("");
    if (gone) setList((all) => all && all.filter((o) => o.id !== c.id));
    else setProblem(`"${c.model}" was not deleted: the server said no or didn't answer.`);
  }

  // only one that is still in the list
  const { above, below, buttons } = choose?.(list?.find((c) => c.id === chosen?.id) ?? null, list) ?? {};
  return (
    <>
      <Modal title={title} className="cabinets-modal" onClose={onClose} problem={problem}
        actions={<>
          {isAdmin ? <button type="button" className="ghost add" disabled={!list} onClick={() => setAdding(true)}>+ Add cabinets…</button>
            : <span className="add muted small">{!!list?.length && "Is yours missing? An admin can add it."}</span>}
          {buttons ? <><button type="button" className="ghost" onClick={onClose}>Cancel</button>{buttons}</> : <button type="button" onClick={onClose}>Close</button>}
        </>}>
        {above}
        {failed && <NoAnswer onRetry={load}>{list ? "This list may be old: the server didn't answer." : "The cabinets didn't load."}</NoAnswer>}
        {!list ? !failed && <p className="muted small">Loading the cabinets…</p>
          : !list.length ? <p className="muted">There are no cabinets in the list yet. {isAdmin ? "Add the DXF drawings of your cabinets." : "An admin can add them from their DXF drawings."}</p>
            : <CabinetList cabinets={list} chosen={chosen} onChoose={setChosen} tools={isAdmin ? (c) => (
              <>
                <button type="button" className="lib-mini" disabled={!!busy} title="Edit" aria-label={`Edit ${c.model}`} onClick={() => void edit(c)}>{busy === c.id ? "…" : "✎"}</button>
                <button type="button" className="lib-mini" disabled={!!busy} title="Delete" aria-label={`Delete ${c.model}`} onClick={() => void remove(c)}>✕</button>
              </>
            ) : undefined} />}
        {below}
      </Modal>
      {adding && list && <AddCabinetsModal list={list} userId={userId} svc={svc} onSaved={saved} onListOld={() => void load()} onClose={() => setAdding(false)} />}
      {editing && (
        <CheckCabinetModal key={editing.old.id} title={`Edit the cabinet: ${editing.old.model}`} drawing={editing.opened.drawing} start={editing.opened}
          list={list ?? []} old={editing.old} userId={userId} onListOld={() => void load()}
          onSaved={(c, replaced) => { saved(c, replaced); setEditing(null); }} onBack={() => setEditing(null)} />
      )}
    </>
  );
}
