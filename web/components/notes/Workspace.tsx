import { notFound } from "next/navigation";
import { getNote, listNotes, listRemoved, noteMatches, relatedQuery, topicDirectory } from "@/lib/notes";
import { requireCtx, inSpace } from "@/lib/space";
import { Icon } from "@/components/ui/Icon";
import { NoteList, noteFilter, type NoteQuery } from "./NoteList";
import { NoteView } from "./NoteView";
import { LegacyDocument } from "../space/LegacyDocument";

export async function Workspace({ slug, noteId, query }: { slug: string; noteId?: string; query: NoteQuery }) {
  const ctx = await requireCtx();
  const data = await inSpace(ctx, async (tx) => {
    const topics = await topicDirectory(tx, ctx.p);
    const note = noteId ? await getNote(tx, ctx.p, slug, noteId) : null;
    if (noteId && !note) return null;
    const list = await listNotes(tx, ctx.p, slug, topics);
    if (!list && !note) return null;
    const legacy = note && ["guide", "skill", "log", "inbox"].includes(note.shape);
    const search = note && !legacy ? relatedQuery(note) : "";
    const related = note && search ? await noteMatches(tx, ctx.p, search, { relatedTo: note, limit: 3 }) : [];
    const removed = list ? await listRemoved(tx, slug) : [];
    return { note, list, related, removed, topics, legacy };
  });
  if (!data) notFound();
  const { list, note, related, removed, topics, legacy } = data;
  if (legacy && note) return <div className="page"><LegacyDocument id={note.docId} q={query} canonical={note.href} /></div>;
  return <div className={`notes-workspace${note ? " notes-reading" : ""}${!list ? " notes-no-list" : ""}`}>
    {list && <NoteList topic={list.topic} rows={list.notes} removed={removed} currentId={noteId} filter={noteFilter(query)} />}
    <section className="note-pane" aria-label="Reading pane">
      {note ? <NoteView key={note.id} note={note} related={related} topics={topics} account={ctx.p.accountId} query={query} />
        : <div className="note-placeholder"><Icon name="file" size={26} /><span>Pick a note to read it</span></div>}
    </section>
  </div>;
}
