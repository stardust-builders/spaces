"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { archiveDoc, confirmDoc, entryAction, moveNoteAction, restoreDeletedNote, restoreDoc } from "@/app/space/actions";
import { ConfirmDialog, Menu, formOf, useAction, useToast } from "@/components/ui/client";
import { Icon } from "@/components/ui/Icon";
import type { Topic } from "@/lib/notes";

interface NoteActionsProps {
  id: string;
  line?: string;
  revision: number;
  slug: string;
  title: string;
  reference: string;
  proposed: boolean;
  deleted: boolean;
  removed?: number;
  canMove: boolean;
  canDelete: boolean;
  back: string;
  editHref: string;
  topics: Topic[];
}

function CopyLinkButton({ reference, title }: { reference: string; title: string }) {
  const toast = useToast();
  return <button className="btn btn-secondary" type="button" onClick={async () => {
    try {
      await navigator.clipboard.writeText(`Spaces note ${reference} (${JSON.stringify(title)}). Please read it with the Spaces read tool.`);
      toast("Copied. Paste it into any app connected to Spaces.");
    } catch { toast("Couldn't copy. Try again.", true); }
  }}><Icon name="link" size={16} />Copy link for your AI</button>;
}

export function NoteActions({ id, line, revision, slug, title, reference, proposed, deleted, removed, canMove, canDelete, back, editHref, topics }: NoteActionsProps) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [deleting, setDeleting] = useState(false);
  const move = useRef<HTMLDialogElement>(null);
  const fields = { id, ...(line ? { line } : {}) };
  const targets = topics.filter((topic) => topic.kind === "user" && topic.slug !== slug && topic.status !== "archived"
    && (line || topic.slug !== "@you"));
  if (deleted) return <button className="btn btn-primary" type="button" disabled={pending} onClick={() =>
    run(removed ? restoreDeletedNote : archiveDoc, formOf({ ...fields, ...(removed ? { revision: removed } : { status: "active" }) }))}><Icon name="undo" />Restore</button>;

  return <>
    <CopyLinkButton reference={reference} title={title} />
    <Link className="btn btn-secondary" href={editHref}><Icon name="edit" size={16} />Edit</Link>
    {proposed && <button className="btn btn-secondary" type="button" disabled={pending} onClick={() =>
      run(line ? entryAction : confirmDoc, formOf({ ...fields, action: "confirm", rev: revision }))}><Icon name="check" size={16} />Confirm</button>}
    {(canMove || canDelete) && <Menu label="Note actions" items={[
      ...(canMove ? [{ label: "Move to topic", icon: "topics", onSelect: () => move.current?.showModal() }] : []),
      ...(canDelete ? [{ label: "Delete", icon: "trash", danger: true, onSelect: () => setDeleting(true) }] : []),
    ]} />}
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
      fields={{ ...fields, action: "delete", status: "archived", fromNotes: "1" }} title={`Delete “${title}”?`}
      body="You can bring it back from History in this topic." confirmLabel="Delete note" onDone={() => router.replace(back)} />}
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
