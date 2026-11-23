import Link from "next/link";
import { renderMarkdown } from "@/lib/markdown";
import { noteBody, type NoteCard, type NoteDetail, type Topic } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { shortDate } from "@/lib/format";
import { AgentIcon } from "@/components/ui";
import { DocEditor } from "@/components/space/DocEditor";
import { RememberNote } from "./SearchDialog";
import { EditWording, NoteActions, RestoreVersion } from "./NoteControls";
import { noteFilter, type NoteQuery } from "./NoteList";

// Mockup D4 (right pane) / M6: the note in serif, who saved it, the earlier version, related notes.
export function NoteView({ note, related, topics, account, query }: {
  note: NoteDetail; related: NoteCard[]; topics: Topic[]; account: string; query: NoteQuery;
}) {
  const filter = noteFilter(query);
  const search = new URLSearchParams(filter === "all" ? {} : { filter });
  const href = note.href + (search.size ? `?${search}` : "");
  const back = topicHref(note.slug) + (search.size ? `?${search}` : "");
  const edit = query.edit === "1" && !note.deleted;
  const earlier = !note.entry && Number(query.rev) !== note.revision && note.revisions.find((revision) => revision.revision === Number(query.rev));
  const body = noteBody(note, earlier ? earlier.revision : undefined);
  const isGuide = note.shape === "guide";
  const isSystem = topics.find((topic) => topic.slug === note.slug)?.kind === "system";
  const editHref = href + (search.size ? "&" : "?") + "edit=1";
  const text = note.entry ? note.snippet : note.title;
  // The newest earlier wording (entries) or the previous saved version (documents).
  const previous = note.history.find((change) => change.different);
  const changedBy = note.history[0];
  const actions = (only?: "manage") => !edit && !earlier && !isGuide ? <NoteActions id={note.docId} revision={note.revision} line={note.entry?.line} title={note.title}
    slug={note.slug} proposed={note.proposed} deleted={note.deleted ?? false} removed={note.removed} only={only}
    canMove={(!!note.entry || note.shape === "artifact") && !isSystem} canDelete={note.shape !== "profile"}
    back={back} topics={topics} editHref={editHref} /> : null;

  return <article className="nv">
    {!note.deleted && !isSystem && <RememberNote account={account} note={{ id: note.id, href: note.href, title: note.title, topic: note.topic, who: note.who, at: note.at }} />}
    <div className="nv-top">
      <Link className="nv-back" href={back}>‹ {note.topic}</Link>
      {!edit && !earlier && !isGuide && !note.deleted && <Link className="nv-edit-m" href={editHref}>Edit</Link>}
      <div className="nv-tools">
        {actions()}
        {earlier && <Link className="nv-btn" href={href}>Back to current</Link>}
      </div>
    </div>
    <div className="nv-reading">
      {edit ? <>
        <p className="nv-text nv-text-editing" dir="auto">{text}</p>
        {note.entry ? <EditWording id={note.docId} slug={note.slug} line={note.entry.line} text={note.snippet} back={href} />
          : <DocEditor id={note.docId} rev={note.revision} body={note.body} back={href} />}
      </> : <>
        <h1 className="nv-text" dir="auto">{text}</h1>
        <p className="nv-by">
          <span className="nv-by-ic"><AgentIcon kind={note.who.kind} px={12} /></span>
          {note.proposed && !note.superseded ? `Guessed by ${note.who.name}` : `Saved by ${note.who.name}`} · {shortDate(note.createdAt)}
        </p>
        {note.deleted && <p className="nv-callout">This note was deleted. You can restore it here.</p>}
        {note.superseded && <p className="nv-callout">
          {note.replacementHref ? <Link href={note.replacementHref}>Replaced by a newer note →</Link> : "Replaced by a newer note"}
        </p>}
        {earlier && <p className="nv-callout">You&apos;re looking at an earlier version · {shortDate(new Date(earlier.created_at).toISOString())}</p>}
        {!note.entry && (body ? <div className="md nv-body" dir="auto" dangerouslySetInnerHTML={{ __html: renderMarkdown(body) }} />
          : <p className="mut nv-body">This page is empty.</p>)}
        {previous && !earlier && <div className="nv-earlier">
          <div className="nv-earlier-h">Earlier version</div>
          {note.entry ? <p className="nv-earlier-text" dir="auto">{previous.wording}</p>
            : <p className="nv-earlier-link"><Link href={`${note.href}?rev=${previous.revision}`} scroll={false}>See the version from {shortDate(previous.at)}</Link></p>}
          <p className="nv-earlier-by">Changed by {changedBy.who.name} · {shortDate(changedBy.at)}
            {!note.deleted && !isGuide && <> · <RestoreVersion id={note.docId} revision={previous.revision} line={note.entry?.line} wording={previous.wording ?? undefined} slug={note.slug}>Restore</RestoreVersion></>}
          </p>
        </div>}
        {related.length > 0 && <>
          <div className="nv-label">Related</div>
          <ul className="nv-related">{related.map((item) => <li key={item.id}><Link href={item.href}>
            <span className="grow" dir="auto">{item.shape === "entry" ? item.snippet || item.title : item.title}</span><span className="nv-chev" aria-hidden="true">›</span>
          </Link></li>)}</ul>
        </>}
      </>}
    </div>
    <div className="nv-bottom">{actions("manage")}</div>
  </article>;
}
