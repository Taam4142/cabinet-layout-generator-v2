/** First sign-in: the name that colleagues see on saved layouts. */
import { useState } from "react";
import Modal from "./Modal";

interface Props {
  /** false = it wasn't stored */
  onSave: (name: string) => Promise<boolean>;
  /** not now: the next start asks again */
  onLater: () => void;
}

export default function WelcomeModal({ onSave, onLater }: Props) {
  const [name, setName] = useState("");
  const [state, setState] = useState<"" | "saving" | "failed">("");

  async function save() {
    if (!name.trim() || state === "saving") return;
    setState("saving");
    if (!(await onSave(name.trim()))) setState("failed"); // when it worked, this window is gone
  }

  return (
    <Modal title="Welcome 👋" className="namep" onClose={onLater}
      problem={state === "failed" ? "Your name was not saved: the server didn't answer. Try again, or go on without it." : null}
      actions={<>
        {state === "failed" && <button type="button" className="ghost" onClick={onLater}>Not now</button>}
        <button type="button" disabled={!name.trim() || state === "saving"} onClick={() => void save()}>{state === "saving" ? "Saving…" : "Save"}</button>
      </>}>
      <p>Pick a display name your teammates will see on shared layouts.</p>
      <input data-focus aria-label="Display name" value={name} maxLength={60} placeholder="e.g. Natchanon K."
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} />
    </Modal>
  );
}
