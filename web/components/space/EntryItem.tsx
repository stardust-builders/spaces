"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { entryAction, confirmDoc, discardDoc } from "@/app/space/actions";
import { AgentIcon } from "../ui/AgentIcon";
import { Icon } from "../ui/Icon";
import { ConfirmDialog, Menu, formOf, useAction } from "../ui/client";
import type { AgentKind } from "@/lib/agents";
import type { DiffLine } from "@/lib/diff";

export interface EntryView {
  docId: string; line: string; text: string; kind: string; date: string; stance: "proposed" | "confirmed";
  whoName: string | null; whoKind: AgentKind | null; when: string; place?: string; placeHref?: string;
}

const KIND: Record<string, string> = { decision: "Decision", preference: "Preference", result: "Result" };

/**
 * One log entry. variant "review": Confirm / Edit & confirm / Discard as buttons.
 * variant "timeline": Confirm (if proposed), with Edit and Delete in the "…" menu behind a dialog.
 * Optimistic: confirmed/discarded items fade out (review) or flip state (timeline) immediately; errors revert.
 */
export function EntryItem({ e, variant = "review", showPlace = true }: { e: EntryView; variant?: "review" | "timeline"; showPlace?: boolean }) {
  const { run, pending } = useAction();
  const [state, setState] = useState<"idle" | "gone" | "confirmed">("idle");
  const [editing, setEditing] = useState(false);
  const [del, setDel] = useState(false);
  const [text, setText] = useState(e.text);
  const tid = useId();
  const stance = state === "confirmed" ? "confirmed" : e.stance;
  const fields = { id: e.docId, line: e.line };

  const act = async (action: "confirm" | "delete" | "edit") => {
    const optimistic = action === "confirm" ? (variant === "review" ? "gone" : "confirmed") : action === "delete" ? "gone" : null;
    if (optimistic) setState(optimistic);
    const r = await run(entryAction, formOf({ ...fields, action, ...(action === "edit" ? { text, wasProposed: e.stance === "proposed" ? "1" : "" } : {}) }));
    if (!r?.ok) setState("idle");
    else if (action === "edit") { setEditing(false); setState(variant === "review" ? "gone" : "confirmed"); }
    return r;
  };

  return (
    <li className={`item ${variant === "timeline" ? "note-item " : ""}${stance}${state === "gone" ? " gone" : ""}${pending ? " pending" : ""}`} aria-busy={pending}>
      {variant === "review" && (e.whoKind ? <AgentIcon kind={e.whoKind} /> : <span className="agent-ic"><Icon name="file" size={14} /></span>)}
      <div className="item-body">
        {variant === "timeline" && !editing && <p className="item-text">{text}</p>}
        <p className="item-meta">
          <b>{e.whoName ?? "An agent"}</b>
          {showPlace && e.place && <><span className="sep" />{e.placeHref ? <Link href={e.placeHref}>{e.place}</Link> : <span>{e.place}</span>}</>}
          <span className="sep" /><time dateTime={e.date}>{variant === "timeline" ? e.date : e.when}</time>
          {variant === "review" && KIND[e.kind] && <span className="badge badge-quiet">{KIND[e.kind]}</span>}
        </p>
        {variant === "review" && !editing && <p className="item-text">{text}</p>}
        {editing ? (
          <form className="item-edit" onSubmit={(ev) => { ev.preventDefault(); void act("edit"); }}>
            <label htmlFor={tid} className="sr">Edit note</label>
            <textarea id={tid} className="textarea" value={text} onChange={(x) => setText(x.target.value)} rows={3} maxLength={2000} autoFocus />
            <div className="row">
              <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !text.trim()}>
                {pending && <span className="spin" aria-hidden="true" />}{e.stance === "proposed" ? "Save & confirm" : "Save"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditing(false); setText(e.text); }}>Cancel</button>
            </div>
          </form>
        ) : (
          <div className="item-acts">
            {stance === "proposed" && <button type="button" className={`btn ${variant === "timeline" ? "btn-ghost" : "btn-confirm"} btn-sm`} onClick={() => act("confirm")} disabled={pending}><Icon name="check" size={15} strokeWidth={2.2} />Confirm</button>}
            {variant === "review" ? <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(true)} disabled={pending}>
                <Icon name="edit" size={15} />Edit &amp; confirm
              </button>
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Discard" onClick={() => act("delete")} disabled={pending}><Icon name="x" size={15} /><span className="hide-m">Discard</span></button>
            </> : <Menu label="More actions for this note" items={[
              { label: stance === "proposed" ? "Edit & confirm" : "Edit", icon: "edit", onSelect: () => { if (!pending) setEditing(true); } },
              { label: stance === "proposed" ? "Discard…" : "Delete note…", icon: "trash", danger: true, onSelect: () => { if (!pending) setDel(true); } },
            ]} />}
          </div>
        )}
      </div>
      {variant === "timeline" && (
        <ConfirmDialog open={del} onClose={() => setDel(false)} action={entryAction} fields={{ ...fields, action: "delete" }} title="Delete this note?"
          body={<>“{e.text.length > 140 ? `${e.text.slice(0, 140)}…` : e.text}” will be removed. Older versions stay in the history.</>} confirmLabel="Delete note" onDone={() => setState("gone")} />
      )}
    </li>
  );
}

export interface DocView { id: string; revision: number; title: string; href: string; whoName: string; whoKind: AgentKind; when: string; isNew: boolean; shapeLabel: string; diff: DiffLine[]; preview: string; place?: string; placeHref?: string }

/** A proposed document (new page or rewritten section) with a diff preview. */
export function DocItem({ d }: { d: DocView }) {
  const { run, pending } = useAction();
  const [gone, setGone] = useState(false);
  const [disc, setDisc] = useState(false);
  const fields = { id: d.id, rev: d.revision };
  return (
    <li className={`item${gone ? " gone" : ""}${pending ? " pending" : ""}`}>
      <AgentIcon kind={d.whoKind} />
      <div className="item-body">
        <p className="item-meta"><b>{d.whoName}</b><span className="sep" /><span>{d.isNew ? `created ${/^[aeiou]/.test(d.shapeLabel) ? "an" : "a"} ${d.shapeLabel}` : `changed the ${d.shapeLabel}`}</span><span className="sep" /><span>{d.when}</span></p>
        <p className="item-text"><Link href={d.href} className="textlink" style={{ fontWeight: 600 }}>{d.title}</Link></p>
        {d.preview && <p className="mut sm" style={{ marginTop: 4 }}>{d.preview}</p>}
        <details className="rdoc" style={{ padding: 0, border: 0 }}>
          <summary><Icon name="chevronRight" size={14} />{d.isNew ? "Preview" : "Show what changed"}</summary>
          <div className="diff" role="region" aria-label="Changes">
            {d.diff.map((l, i) => <div key={i} className={l.t}>{l.s || " "}</div>)}
          </div>
        </details>
        <div className="item-acts">
          <button type="button" className="btn btn-confirm btn-sm" disabled={pending} onClick={async () => { setGone(true); const r = await run(confirmDoc, formOf(fields)); if (!r?.ok) setGone(false); }}>
            <Icon name="check" size={15} strokeWidth={2.2} />Confirm
          </button>
          <Link className="btn btn-secondary btn-sm" href={`${d.href}?edit=1`}><Icon name="edit" size={15} />Edit</Link>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="Discard" onClick={() => setDisc(true)} disabled={pending}><Icon name="x" size={15} /><span className="hide-m">Discard</span></button>
        </div>
      </div>
      <ConfirmDialog open={disc} onClose={() => setDisc(false)} action={discardDoc} fields={fields} title={d.isNew ? "Discard this new page?" : "Discard this change?"}
        body={d.isNew ? <>“{d.title}” will be deleted.</> : <>The {d.shapeLabel} goes back to the previous version. The rejected change stays in the history.</>} confirmLabel="Discard" onDone={() => setGone(true)} />
    </li>
  );
}
