import Link from "next/link";
import { AgentIcon, Chevron } from "../ui";
import { ago } from "@/lib/format";
import { lineDiff } from "@/lib/diff";
import { cleanMarkdown, firstLine } from "@/lib/content";
import type { Change, Entry, ReviewDoc, ReviewEntry, TopicCard } from "@/lib/data";
import type { EntryView, DocView } from "./EntryItem";

export const toEntryView = (e: Entry | ReviewEntry): EntryView => ({
  docId: e.docId, line: e.line, text: e.text, kind: e.kind, date: e.date, stance: e.stance,
  whoName: e.who?.name ?? null, whoKind: e.who?.kind ?? null, when: e.at ? ago(e.at) : ago(`${e.date}T12:00:00Z`),
  place: "place" in e ? e.topic : undefined,
  placeHref: "place" in e ? (e.place === "profile" ? "/space/profile" : e.topicSlug ? `/space/topics/${e.topicSlug}` : undefined) : undefined,
});

const SHAPE: Record<string, string> = { overview: "overview", artifact: "page", skill: "skill", profile: "profile" };
export const toDocView = (d: ReviewDoc): DocView => ({
  id: d.id, revision: d.revision, title: d.shape === "overview" ? `${d.topic ?? d.title} overview` : d.title, href: d.shape === "profile" ? "/space/profile" : `/space/doc/${d.id}`,
  whoName: d.who.name, whoKind: d.who.kind, when: ago(d.at), isNew: d.isNew, shapeLabel: SHAPE[d.shape] ?? "page",
  diff: d.isNew ? d.body.split("\n").slice(0, 60).map((s) => ({ t: "add" as const, s })) : lineDiff(d.prev ?? "", d.body),
  preview: d.isNew ? firstLine(d.body) : "",
  place: d.topic ?? undefined, placeHref: d.topicSlug ? `/space/topics/${d.topicSlug}` : undefined,
});

/** "Claude noted in Kitchen renovation", then the note itself. */
export function ChangeLine({ c }: { c: Change }) {
  return (
    <li className="feed-item">
      <AgentIcon kind={c.who.kind} px={16} bare />
      <div className="feed-text">
        <p><b>{c.who.name}</b> {c.verb}{c.target ? <> <Link href={c.href}>{c.target}</Link></> : null}</p>
        {c.snippet && <p className="feed-quote">{c.snippet.length > 220 ? `${c.snippet.slice(0, 220)}…` : c.snippet}</p>}
        <time className="feed-when" dateTime={c.at}>{ago(c.at)}</time>
      </div>
    </li>
  );
}

export function TopicRow({ t }: { t: TopicCard }) {
  return (
    <Link href={`/space/topics/${t.slug}`} className="topic-item">
      <span className="grow">
        <span className="topic-item-h"><b>{t.title}</b><time dateTime={new Date(t.updatedAt).toISOString()}>{ago(t.updatedAt)}</time></span>
        {t.summary && <span className="topic-item-sum">{t.summary}</span>}
      </span>
      <Chevron />
    </Link>
  );
}

export const cleanOverview = (b: string) => cleanMarkdown(b);
