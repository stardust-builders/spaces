"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { confirmAllEntries, confirmDoc, discardDoc, entryAction } from "@/app/space/actions";
import { AgentIcon } from "../ui/AgentIcon";
import { ConfirmDialog, formOf, useAction } from "../ui/client";
import type { DocView, EntryView } from "./EntryItem";

// Mockup D5/M7: one card per guess. Confirm / Edit / Discard.
const meta = (who: string | null, kind: EntryView["whoKind"], place: string | undefined, when: string) =>
  <p className="rv-meta">{kind && <AgentIcon kind={kind} size="sm" />}{who ?? "An agent"} guessed{place ? ` in ${place}` : ""} · {when}</p>;

export function ReviewEntryCard({ e }: { e: EntryView }) {
  const { run, pending } = useAction();
  const [gone, setGone] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(e.text);
  const tid = useId();
  const act = async (action: "confirm" | "delete" | "edit") => {
    setGone(true);
    const r = await run(entryAction, formOf({ id: e.docId, line: e.line, action, ...(action === "edit" ? { text, wasProposed: "1" } : {}) }));
    if (!r?.ok) setGone(false);
  };
  if (gone) return null;
  return <li className="rv-card" aria-busy={pending}>
    <div className="rv-body">
      {editing ? <form className="rv-edit" onSubmit={(ev) => { ev.preventDefault(); void act("edit"); }}>
        <label htmlFor={tid} className="sr">Edit this note</label>
        <textarea id={tid} className="textarea" value={text} onChange={(x) => setText(x.target.value)} rows={3} maxLength={2000} autoFocus />
      </form> : <p className="rv-text" dir="auto">{text}</p>}
      {meta(e.whoName, e.whoKind, e.place, e.when)}
    </div>
    <div className="rv-acts">
      {editing ? <>
        <button type="button" className="rv-btn rv-confirm" disabled={pending || !text.trim()} onClick={() => act("edit")}>Save &amp; confirm</button>
        <button type="button" className="rv-btn" onClick={() => { setEditing(false); setText(e.text); }}>Cancel</button>
      </> : <>
        <button type="button" className="rv-btn rv-confirm" disabled={pending} onClick={() => act("confirm")}>Confirm</button>
        <button type="button" className="rv-btn" disabled={pending} onClick={() => setEditing(true)}>Edit</button>
        <button type="button" className="rv-btn rv-discard" disabled={pending} onClick={() => act("delete")}>Discard</button>
      </>}
    </div>
  </li>;
}

export function ReviewDocCard({ d }: { d: DocView }) {
  const { run, pending } = useAction();
  const [gone, setGone] = useState(false);
  const [discard, setDiscard] = useState(false);
  const fields = { id: d.id, rev: d.revision };
  if (gone) return null;
  return <li className="rv-card">
    <div className="rv-body">
      <p className="rv-text"><Link href={d.href}>{d.title}</Link></p>
      {d.preview && <p className="rv-preview">{d.preview}</p>}
      <p className="rv-meta"><AgentIcon kind={d.whoKind} size="sm" />{d.whoName} {d.isNew ? "wrote this" : "changed this"}{d.place ? ` in ${d.place}` : ""} · {d.when}</p>
    </div>
    <div className="rv-acts">
      <button type="button" className="rv-btn rv-confirm" disabled={pending} onClick={async () => { setGone(true); const r = await run(confirmDoc, formOf(fields)); if (!r?.ok) setGone(false); }}>Confirm</button>
      <Link className="rv-btn" href={`${d.href}?edit=1`}>Edit</Link>
      <button type="button" className="rv-btn rv-discard" disabled={pending} onClick={() => setDiscard(true)}>Discard</button>
    </div>
    <ConfirmDialog open={discard} onClose={() => setDiscard(false)} action={discardDoc} fields={fields} title={d.isNew ? "Discard this new page?" : "Discard this change?"}
      body={d.isNew ? <>“{d.title}” will be deleted.</> : <>The {d.shapeLabel} goes back to the previous version. The rejected change stays in the history.</>} confirmLabel="Discard" onDone={() => setGone(true)} />
  </li>;
}

export function ConfirmAllLink({ ids, n }: { ids: string[]; n: number }) {
  const { run, pending } = useAction();
  return <button type="button" className="rv-all" disabled={pending} aria-busy={pending}
    onClick={() => run(confirmAllEntries, formOf({ ids: ids.join(",") }))}>
    Confirm all<span className="rv-all-n"> {n}</span>
  </button>;
}
