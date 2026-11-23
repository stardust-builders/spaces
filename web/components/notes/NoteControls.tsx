"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { archiveDoc, confirmDoc, entryAction, moveNoteAction, restoreDeletedNote, restoreDoc } from "@/app/space/actions";
import { ConfirmDialog, formOf, useAction } from "@/components/ui/client";
import type { Topic } from "@/lib/notes";

interface NoteActionsProps {
  id: string;
  line?: string;
  revision: number;
  slug: string;
  title: string;
  /** "manage": only Move and Forget (the phone layout puts Edit at the top). */
  only?: "manage";
  proposed: boolean;
  deleted: boolean;
  removed?: number;
  canMove: boolean;
  canDelete: boolean;
  back: string;
  editHref: string;
  topics: Topic[];
}

export function NoteActions({ id, line, revision, slug, title, proposed, deleted, removed, canMove, canDelete, back, editHref, topics, only }: NoteActionsProps) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [deleting, setDeleting] = useState(false);
  const move = useRef<HTMLDialogElement>(null);
  const fields = { id, ...(line ? { line } : {}) };
  const targets = topics.filter((topic) => topic.kind === "user" && topic.slug !== slug && topic.status !== "archived"
    && (line || topic.slug !== "@you"));
  if (deleted) return <button className="nv-btn" type="button" disabled={pending} onClick={() =>
    run(removed ? restoreDeletedNote : archiveDoc, formOf({ ...fields, ...(removed ? { revision: removed } : { status: "active" }) }))}>Restore</button>;

  return <>
    {!only && proposed && <button className="nv-btn" type="button" disabled={pending} onClick={() =>
      run(line ? entryAction : confirmDoc, formOf({ ...fields, action: "confirm", rev: revision }))}>Confirm</button>}
    {!only && <Link className="nv-btn" href={editHref}>Edit</Link>}
    {canMove && <button className="nv-btn" type="button" onClick={() => move.current?.showModal()}>Move</button>}
    {canDelete && <button className="nv-btn nv-forget" type="button" onClick={() => setDeleting(true)}>Forget</button>}
    {canMove && <dialog className="note-form-dialog" aria-label="Move note to topic" ref={move}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const target = new FormData(event.currentTarget).get("target")?.toString();
        const result = await run(moveNoteAction, formOf({ ...fields, target }));
        if (result?.href) { move.current?.close(); router.replace(result.href); }
      }}>
        <h2>Move to topic</h2>
        <label className="field">Choose a topic
          <select className="select" name="target">{targets.map((topic) => <option key={topic.slug} value={topic.slug}>{topic.title}</option>)}</select>
        </label>
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={pending || !targets.length}>Move note</button>
          <button className="btn btn-ghost" type="button" onClick={() => move.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>}
    {canDelete && <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} action={line ? entryAction : archiveDoc}
      fields={{ ...fields, action: "delete", status: "archived", fromNotes: "1" }} title={`Forget “${title.length > 60 ? title.slice(0, 60) + "…" : title}”?`}
      body="Agents stop using it. You can bring it back from History in this topic." confirmLabel="Forget" onDone={() => router.replace(back)} />}
  </>;
}

export function EditWording({ id, slug, line, text, back }: { id: string; slug: string; line: string; text: string; back: string }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [body, setBody] = useState(text);
  return <form className="stack note-edit" onSubmit={async (event) => {
    event.preventDefault();
    const res = await run(entryAction, formOf({ id, line, text: body, folder: slug, action: "edit" }));
    if (res?.ok) router.replace(res.href ?? back);
  }}>
    <label className="field">Note<textarea className="textarea" rows={6} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} autoFocus required /></label>
    <div className="row">
      <button className="btn btn-primary" type="submit" disabled={pending || body.trim() === text || !body.trim()}>Save changes</button>
      <Link className="btn btn-ghost" href={back}>Cancel</Link>
    </div>
  </form>;
}

export function RestoreVersion({ id, revision, line, wording, slug, children }: { id: string; revision: number; line?: string; wording?: string; slug: string; children: ReactNode }) {
  const { run, pending } = useAction();
  const router = useRouter();
  return <button type="button" className="btn btn-secondary restore-version" disabled={pending} onClick={async () => {
    const res = await run(line ? entryAction : restoreDoc, formOf({ id, revision, line, text: wording, folder: slug, action: "edit" }));
    if (res?.href) router.replace(res.href);
  }}>{children}</button>;
}
