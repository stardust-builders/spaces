"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { editDoc, restoreDoc, archiveDoc, deleteDoc } from "@/app/space/actions";
import { Icon } from "../ui/Icon";
import { ConfirmAction, OverflowActions, formOf, useAction, type OverflowItem } from "../ui/client";

export function DocEditor({ id, rev, body, back, hint }: { id: string; rev: number; body: string; back: string; hint?: string }) {
  const { run, pending } = useAction();
  const router = useRouter();
  const [text, setText] = useState(body);
  return (
    <form className="doc-editor stack" onSubmit={async (e) => {
      e.preventDefault();
      const r = await run(editDoc, formOf({ id, rev, body: text }));
      if (r?.ok) router.push(back, { scroll: false });
    }}>
      <div className="field">
        <label htmlFor="doc-body">Content <span className="mut" style={{ fontWeight: 400 }}>(Markdown)</span></label>
        <textarea id="doc-body" className="textarea" value={text} onChange={(e) => setText(e.target.value)} spellCheck autoFocus aria-describedby="doc-body-hint" />
        <span className="hint" id="doc-body-hint">{hint ?? "Saved as a new version, confirmed by you. Earlier versions stay in the history."}</span>
      </div>
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={pending || text === body}>{pending && <span className="spin" aria-hidden="true" />}Save changes</button>
        <Link className="btn btn-ghost" href={back} scroll={false}>Cancel</Link>
      </div>
    </form>
  );
}

export function RestoreButton({ id, revision, isLog }: { id: string; revision: number; isLog: boolean }) {
  const router = useRouter();
  return (
    <ConfirmAction action={restoreDoc} fields={{ id, revision }} trigger={`Restore version ${revision}`} triggerIcon="undo" triggerClass="btn btn-secondary btn-sm" danger={false}
      title={`Restore version ${revision}?`} confirmLabel="Restore"
      body={isLog ? "This replaces the current notes with this older version, so notes added after it disappear from the current page. They stay in the history." : "It becomes the newest version. Nothing is lost: the current version stays in the history."}
      onDone={() => router.push(`/space/doc/${id}`, { scroll: false })} />
  );
}

export function DocMenu({ id, title, status, back, canArchive }: { id: string; title: string; status: string; back: string; canArchive: boolean }) {
  if (!canArchive) return null;
  const items: (OverflowItem | "sep")[] = [
    { label: status === "active" ? "Archive" : "Unarchive", icon: "archive", action: archiveDoc, fields: { id, status: status === "active" ? "archived" : "active" } },
    "sep",
    { label: "Delete permanently…", icon: "trash", danger: true, action: deleteDoc, fields: { id, back },
      confirm: { title: `Delete “${title}”?`, body: "The page and its whole version history are deleted permanently. This can't be undone.", confirmLabel: "Delete" } },
  ];
  return <OverflowActions items={items} label="Page actions" />;
}

export { Icon };
