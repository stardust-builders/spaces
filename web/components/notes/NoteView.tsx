import Link from "next/link";
import { renderMarkdown } from "@/lib/markdown";
import { KIND_LABEL } from "@/lib/content";
import { noteBody, type NoteCard, type NoteDetail, type Topic } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { AgentIcon, Icon } from "@/components/ui";
import { DocEditor } from "@/components/space/DocEditor";
import { DetailsFrame, LocalTime } from "./DetailsFrame";
import { RememberNote } from "./SearchDialog";
import { EditWording, NoteActions, RestoreVersion } from "./NoteControls";
import { noteFilter, type NoteQuery } from "./NoteList";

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
  const provenance = <><AgentIcon kind={note.who.kind} size="sm" />{note.who.name}</>;
  const history = <>
    <h3>History</h3>
    <ul>{note.history.map((change) => {
      const revisionLink = new URLSearchParams(search);
      revisionLink.set("rev", String(change.revision));
      revisionLink.set("details", "1");
      return <li key={change.revision}>
        <div className="detail-who"><AgentIcon kind={change.who.kind} size="sm" />{change.who.name}</div>
        <small><LocalTime iso={change.at} /></small>
        {change.different && !note.deleted && (note.entry ? <>
          <p className="detail-old-wording">{change.wording}</p>
          <RestoreVersion id={note.docId} line={note.entry.line} wording={change.wording ?? ""} revision={change.revision} slug={note.slug}>Restore this wording</RestoreVersion>
        </> : <>
          <Link className="detail-history-link" href={`${note.href}?${revisionLink}`} scroll={false}>View version</Link>
          {!isGuide && <RestoreVersion id={note.docId} revision={change.revision} slug={note.slug}>Restore</RestoreVersion>}
        </>)}
      </li>;
    })}</ul>
  </>;
  const article = <>
    <nav className="note-crumb" aria-label="Breadcrumb">
      <Link href={back}><Icon name="chevronLeft" size={16} />{note.topic}</Link>
      <span aria-hidden="true">/</span><span>{note.shape === "entry" ? "Note" : "Document"}</span>
    </nav>
    {!note.deleted && !isSystem && <RememberNote account={account} note={{
      id: note.id, href: note.href, title: note.title, topic: note.topic, who: note.who, at: note.at,
    }} />}
    <div className="note-toolbar">
      {!edit && !earlier && !isGuide && <NoteActions id={note.docId} revision={note.revision} line={note.entry?.line} title={note.title}
        reference={note.entry ? note.id : note.path} slug={note.slug} proposed={note.proposed} deleted={note.deleted ?? false} removed={note.removed}
        canMove={(!!note.entry || note.shape === "artifact") && !isSystem} canDelete={note.shape !== "profile"}
        back={back} topics={topics} editHref={href + (search.size ? "&" : "?") + "edit=1"} />}
      {earlier && <Link className="btn btn-secondary" href={href}>Back to current</Link>}
    </div>
    <div className="note-reading">
      <span className="note-chip">{note.entry ? KIND_LABEL[note.entry.kind] ?? "Note" : note.shape === "overview" ? "Summary" : "Document"}</span>
      <h1 dir="auto">{note.title}</h1>
      <p className="note-byline">Saved by {provenance}<span aria-hidden="true">·</span><LocalTime iso={note.createdAt} /></p>
      {note.deleted && <p className="note-callout">This note was deleted. You can restore it here.</p>}
      {note.superseded && <p className="note-callout">
        {note.replacementHref ? <Link href={note.replacementHref}>Replaced by a newer note <Icon name="arrowRight" size={16} /></Link> : "Replaced by a newer note"}
      </p>}
      {earlier && <p className="note-callout">Earlier version · <LocalTime iso={new Date(earlier.created_at).toISOString()} /></p>}
      {edit ? note.entry
        ? <EditWording id={note.docId} slug={note.slug} line={note.entry.line} text={note.snippet} back={href} />
        : <DocEditor id={note.docId} rev={note.revision} body={note.body} back={href} />
        : body ? <div className="md note-body" dir="auto" dangerouslySetInnerHTML={{ __html: renderMarkdown(body) }} />
          : <p className="mut note-body">This page is empty.</p>}
    </div>
  </>;
  return <DetailsFrame article={article} showDetails={query.details === "1"} details={
    <dl>
      <dt>Topic</dt><dd><Link href={back}>{note.topic}</Link></dd>
      <dt>Saved by</dt><dd>{provenance}</dd>
      <dt>Created</dt><dd><LocalTime iso={note.createdAt} /></dd>
      <dt>Updated</dt><dd><LocalTime iso={note.updatedAt} /></dd>
      <dt>Status</dt><dd>{note.deleted ? "Deleted" : note.superseded ? "Replaced"
        : note.proposed ? `Suggested by ${note.who.name}` : note.confirmedByYou ? "Confirmed by you" : "Confirmed"}</dd>
    </dl>
  } history={history} related={<>
    <h3>Related</h3>
    {related.length ? <ul>{related.map((item) => <li key={item.id}><Link href={item.href}><b>{item.title}</b><small>{item.topic}</small></Link></li>)}</ul>
      : <p className="mut sm">No related notes yet.</p>}
  </>} />;
}
