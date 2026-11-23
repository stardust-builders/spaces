import Link from "next/link";
import { AgentIcon, Icon } from "@/components/ui";
import { ago } from "@/lib/format";
import type { NoteCard, Topic } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { TopicActions } from "./TopicControls";

export type NoteFilter = "all" | "suggested" | "documents";
export type NoteQuery = { filter?: string; edit?: string; rev?: string; details?: string; history?: string };

const filters = [["all", "All"], ["suggested", "Suggested"], ["documents", "Documents"]] as const;
export const noteFilter = (query: NoteQuery): NoteFilter => filters.find(([key]) => key === query.filter)?.[0] ?? "all";

export function NoteList({ topic, rows, removed, currentId, filter }: { topic: Topic; rows: NoteCard[]; removed: NoteCard[]; currentId?: string; filter: NoteFilter }) {
  const current = rows.find((note) => note.id === currentId);
  const list = rows.filter((note) => !note.deleted && !note.superseded && (filter === "all"
    || (filter === "suggested" ? note.proposed : ["overview", "artifact", "profile"].includes(note.shape))));
  const replaced = rows.filter((note) => note.superseded && !note.deleted);
  const deleted = [...removed, ...rows.filter((note) => note.deleted)];
  const base = topicHref(topic.slug);
  const currentFilter = filter !== "all" ? `?filter=${filter}` : "";

  const row = (note: NoteCard) => (
    <li key={note.id}>
      <Link className={`note-row${note.superseded || note.deleted ? " note-row-quiet" : ""}`} href={note.href + currentFilter}
        aria-current={note.id === currentId ? "page" : undefined}>
        <span className="note-row-title">{note.title}</span>
        {note.snippet && <span className="note-snippet" dir="auto">{note.snippet}</span>}
        <span className="note-row-meta">
          <AgentIcon kind={note.who.kind} size="sm" />{note.who.name}<span aria-hidden="true">·</span><time dateTime={note.at}>{ago(note.at)}</time>
          {note.proposed && !note.superseded && <span className="note-chip">Suggested</span>}
          {note.shape === "artifact" && topic.kind !== "system" && <span className="note-chip">Saved document</span>}
          {note.superseded && !note.deleted && <span>Replaced</span>}
        </span>
      </Link>
    </li>
  );

  return <section className="note-list" aria-labelledby="topic-title">
    <header className="note-list-header">
      <Link className="note-back" href="/space"><Icon name="chevronLeft" size={16} />Home</Link>
      <div className="note-list-heading">
        <div>
          {currentId ? <h2 id="topic-title">{topic.title}</h2> : <h1 id="topic-title">{topic.title}</h1>}
          <p>{topic.count} {topic.slug === "@you" ? (topic.count === 1 ? "fact" : "facts") : (topic.count === 1 ? "note" : "notes")}
            {topic.updatedAt && <> · updated {ago(topic.updatedAt)}</>}
            {topic.status === "archived" && " · archived"}
          </p>
        </div>
        <TopicActions topic={topic} />
      </div>
      <nav className="note-filters" aria-label="Filter notes">
        {filters.map(([key, label]) => <Link key={key} href={(current?.href ?? base) + (key === "all" ? "" : `?filter=${key}`)}
          aria-current={filter === key ? "page" : undefined} scroll={false}>{label}</Link>)}
      </nav>
    </header>
    <div className="note-list-items">
      {!!list.length && <ul>{list.map(row)}</ul>}
      {!list.some((note) => !["overview", "profile"].includes(note.shape)) && <p className="note-list-empty">
        {filter === "all" ? topic.slug === "inbox" ? "Nothing here yet. Notes your agents couldn’t file under a topic land here."
          : topic.slug === "@you" ? "Your apps can save preferences here." : `Nothing here yet. When an app saves something about ${topic.title}, it shows up here.`
          : filter === "suggested" ? "No suggested notes here." : "No saved documents here."}
      </p>}
      {replaced.length > 0 && <details open={Boolean(current?.superseded) || undefined} className="note-list-disclosure">
        <summary>Show replaced notes</summary><ul>{replaced.map(row)}</ul>
      </details>}
      {deleted.length > 0 && <details open={Boolean(current?.deleted) || undefined} className="note-list-disclosure">
        <summary>History · deleted notes</summary><ul>{deleted.map(row)}</ul>
      </details>}
    </div>
  </section>;
}
