import Link from "next/link";
import { BackLink, Chevron, SavedBy, ShowMore } from "@/components/ui";
import type { NoteCard, Topic } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { AddNote, TopicActions } from "./TopicControls";

export type NoteFilter = "all" | "suggested" | "documents";
export type NoteQuery = { filter?: string; edit?: string; rev?: string; details?: string; history?: string };

/** Notes listed before "Show more". */
const SHOWN = 20;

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
        <span className="grow">
          <span className="note-row-title" dir="auto">{note.shape === "entry" ? note.snippet || note.title : note.title}</span>
          {note.shape !== "entry" && note.snippet && <span className="note-snippet" dir="auto">{note.snippet}</span>}
          <SavedBy who={note.who} at={note.at} />
        </span>
        <Chevron />
      </Link>
    </li>
  );

  return <section className="note-list" aria-labelledby="topic-title">
    <header className="note-list-header">
      <div className="note-list-top">
        <BackLink href="/space">Home</BackLink>
        <span className="note-list-tools">
          {topic.kind === "user" && topic.status !== "archived" && <AddNote topic={topic} />}
          <TopicActions topic={topic} />
        </span>
      </div>
      <div className="note-list-heading">
        {currentId ? <h2 id="topic-title">{topic.title}</h2> : <h1 id="topic-title">{topic.title}</h1>}
        <span className="note-list-tools note-list-tools-d">
          {topic.kind === "user" && topic.status !== "archived" && <AddNote topic={topic} />}
          <TopicActions topic={topic} />
        </span>
      </div>
      {topic.status === "archived" && <p className="note-list-sub">Archived</p>}
      {filter !== "all" && <p className="note-list-sub"><Link href={current?.href ?? base} scroll={false}>{filter === "suggested" ? "Suggested only" : "Documents only"} ×</Link></p>}
    </header>
    <div className="note-list-items">
      {!!list.length && <ul>{list.slice(0, SHOWN).map(row)}</ul>}
      {list.length > SHOWN && <ShowMore open={list.findIndex((note) => note.id === currentId) >= SHOWN}><ul>{list.slice(SHOWN).map(row)}</ul></ShowMore>}
      {!list.some((note) => !["overview", "profile"].includes(note.shape)) && <p className="note-list-empty">
        {filter === "all" ? topic.slug === "inbox" ? "Nothing here. Spaces files these notes into topics for you."
          : topic.slug === "@you" ? "Your apps can save preferences here." : "Notes your apps save about this topic show up here."
          : filter === "suggested" ? "No suggested notes here." : "No saved documents here."}
      </p>}
      {replaced.length > 0 && <details open={Boolean(current?.superseded) || undefined} className="note-list-disclosure">
        <summary>Replaced notes</summary><ul>{replaced.map(row)}</ul>
      </details>}
      {deleted.length > 0 && <details open={Boolean(current?.deleted) || undefined} className="note-list-disclosure">
        <summary>Deleted notes</summary><ul>{deleted.map(row)}</ul>
      </details>}
    </div>
  </section>;
}
