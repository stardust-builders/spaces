"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { addNote, saveTopic, topicStatus } from "@/app/space/actions";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog, OverflowActions, formOf, useAction, type OverflowItem } from "@/components/ui/client";
import { useState } from "react";
import type { Topic } from "@/lib/notes";

export function TopicForm({ topic, triggerClass }: { topic?: Topic; triggerClass?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { run, pending } = useAction();
  const title = topic ? "Rename topic" : "New topic";
  return <>
    <button type="button" className={triggerClass ?? "btn btn-ghost"} onClick={() => dialog.current?.showModal()}>
      <Icon name={topic ? "edit" : "plus"} size={16} />{topic ? "Rename" : title}
    </button>
    <dialog className="note-form-dialog" ref={dialog} aria-label={title}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const res = await run(saveTopic, new FormData(event.currentTarget));
        if (res?.ok) {
          dialog.current?.close();
          if (res.href) router.push(res.href);
        }
      }}>
        <h2>{title}</h2>
        {topic?.id && <input type="hidden" name="id" value={topic.id} />}
        <label className="field">Name<input className="input" name="title" defaultValue={topic?.title} maxLength={80} required /></label>
        {!topic && <label className="field">One-line summary <span className="mut sm">Optional</span><input className="input" name="summary" maxLength={240} /></label>}
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={pending}>{topic ? "Save name" : "Create topic"}</button>
          <button className="btn btn-ghost" type="button" onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  </>;
}

export function TopicActions({ topic }: { topic: Topic }) {
  const router = useRouter();
  const rename = useRef<HTMLDivElement>(null);
  const [hide, setHide] = useState(false);
  const id = topic.id;
  if (!id || topic.slug === "inbox") return null;
  const statusOption = (status: string, label: string, icon: string): OverflowItem => ({
    label, icon, action: topicStatus, fields: { id, status },
  });
  if (topic.kind === "system") return <>
    <OverflowActions label="Getting Started actions" items={[{ label: "Hide Getting Started", icon: "archive", onSelect: () => setHide(true) }]} />
    <ConfirmDialog open={hide} onClose={() => setHide(false)} action={topicStatus} fields={{ id, status: "archived" }}
      title="Hide Getting Started?" body="It moves out of your list. You can still open it from a saved link." confirmLabel="Hide Getting Started"
      danger={false} onDone={() => router.push("/space/t/inbox")} />
  </>;
  const items: (OverflowItem | "sep")[] = [
    { label: "Rename", icon: "edit", onSelect: () => rename.current?.querySelector("button")?.click() },
    ...(topic.status !== "paused" ? [statusOption("paused", "Pause", "clock")] : []),
    ...(topic.status !== "done" ? [statusOption("done", "Mark done", "check")] : []),
    ...(topic.status !== "active" ? [statusOption("active", "Mark active", "refresh")] : []),
    ...(topic.status !== "archived" ? [{
      ...statusOption("archived", "Archive", "archive"),
      confirm: { title: `Archive “${topic.title}”?`, body: "It moves out of your topic list. You can reopen it from a saved link.", confirmLabel: "Archive topic" },
    }] : []),
  ];
  return <><OverflowActions label="Topic actions" items={items} /><div ref={rename} className="topic-rename-trigger"><TopicForm topic={topic} /></div></>;
}

export function HideStarter({ topic }: { topic: Topic }) {
  const { run, pending } = useAction();
  const router = useRouter();
  return <button className="btn btn-ghost" type="button" onClick={async () => {
    const result = await run(topicStatus, formOf({ id: topic.id, status: "archived" }));
    if (result?.ok && location.pathname.startsWith("/space/t/getting-started")) router.push("/space/t/inbox");
  }} disabled={pending}>Hide Getting Started</button>;
}

/** "Add note" (mockup D4/M5): a plain accent link that opens a one-field dialog. */
export function AddNote({ topic }: { topic: Topic }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { run, pending } = useAction();
  const [text, setText] = useState("");
  return <>
    <button type="button" className="add-note" onClick={() => dialog.current?.showModal()}>Add note</button>
    <dialog className="note-form-dialog" ref={dialog} aria-label={`Add a note to ${topic.title}`}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const res = await run(addNote, formOf({ folder: topic.slug, text }));
        if (res?.ok) { setText(""); dialog.current?.close(); }
      }}>
        <h2>Add a note</h2>
        <label className="field">Note for {topic.title}
          <textarea className="textarea" rows={4} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} required />
        </label>
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={pending || !text.trim()}>Save note</button>
          <button className="btn btn-ghost" type="button" onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  </>;
}
