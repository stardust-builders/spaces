"use client";

import { useRef, useState } from "react";
import { addNote } from "@/app/space/actions";
import { Icon } from "@/components/ui/Icon";
import { formOf, useAction } from "@/components/ui/client";

/** "Add something about you": the same one-field dialog and action as "Add note" on a topic, filed to the profile. */
export function YouAdd() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { run, pending } = useAction();
  const [text, setText] = useState("");
  return <>
    <button type="button" className="btn btn-primary btn-lg" onClick={() => dialog.current?.showModal()}><Icon name="plus" size={18} strokeWidth={2} />Add something about you</button>
    <dialog className="note-form-dialog" ref={dialog} aria-label="Add something about you">
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const res = await run(addNote, formOf({ folder: "@you", text }));
        if (res?.ok) { setText(""); dialog.current?.close(); }
      }}>
        <h2><label htmlFor="you-add-text">Add something about you</label></h2>
          <textarea id="you-add-text" className="textarea" rows={4} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} required />
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={pending || !text.trim()}>Add</button>
          <button className="btn btn-ghost" type="button" onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  </>;
}
