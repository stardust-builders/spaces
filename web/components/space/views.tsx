import Link from "next/link";
import { AgentIcon, Icon, Badge, Dot } from "../ui";
import { ago, plural } from "@/lib/format";
import { lineDiff } from "@/lib/diff";
import { cleanMarkdown, firstLine } from "@/lib/content";
import type { Change, Entry, ReviewDoc, ReviewEntry, TopicCard, AgentRow } from "@/lib/data";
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

/** "Claude noted in Kitchen renovation: 'Chose oak countertops'". */
export function ChangeLine({ c, showWhen = true }: { c: Change; showWhen?: boolean }) {
  return (
    <li className="feed-item">
      <AgentIcon kind={c.who.kind} size="sm" />
      <p className="feed-text">
        <b>{c.who.name}</b> {c.verb}{c.target ? <> <Link href={c.href}>{c.target}</Link></> : null}
        {c.snippet && <q className="feed-quote">{c.snippet.length > 220 ? `${c.snippet.slice(0, 220)}…` : c.snippet}</q>}
        {showWhen && (
          <span className="feed-when">
            {ago(c.at)}
            {c.stance === "proposed" && c.who.kind !== "you" && <><span aria-hidden="true">·</span><span style={{ color: "var(--warn)" }}>needs review</span></>}
          </span>
        )}
      </p>
    </li>
  );
}

export function TopicCardView({ t }: { t: TopicCard }) {
  return (
    <Link href={`/space/topics/${t.slug}`} className="card topic-card">
      <h3>{t.title}{t.status !== "active" && <Badge tone="quiet">{t.status === "done" ? "Done" : t.status === "paused" ? "Paused" : "Archived"}</Badge>}</h3>
      <p>{t.summary || "No summary yet. Agents fill this in as you work on it."}</p>
      <div className="tc-foot">
        {t.lastWho && <AgentIcon kind={t.lastWho.kind} size="sm" title={t.lastWho.name} />}
        <span>{t.lastWho ? `${t.lastWho.name} · ` : ""}{ago(t.updatedAt)}</span>
        <span aria-hidden="true">·</span>
        <span>{plural(t.entries, "note")}</span>
        {t.proposed > 0 && <Badge tone="proposed">{t.proposed} to review</Badge>}
      </div>
    </Link>
  );
}

export function UnsortedCard({ t }: { t: TopicCard }) {
  return (
    <Link href={`/space/topics/${t.slug}`} className="card unsorted">
      <span className="unsorted-ic"><Icon name="inbox" /></span>
      <span className="grow"><b>Unsorted</b><span>{t.entries ? `${plural(t.entries, "note")} agents couldn't file under a topic` : "Notes agents couldn't file under a topic land here"}</span></span>
      {t.proposed > 0 && <Badge tone="proposed">{t.proposed} to review</Badge>}
      <Icon name="chevronRight" size={16} />
    </Link>
  );
}

export function AgentLine({ a }: { a: AgentRow }) {
  return (
    <li className="agent-row">
      <AgentIcon kind={a.kind} />
      <span className="grow"><b>{a.name}</b><small>{a.healthy ? "Active" : "Idle"} · last seen {ago(a.lastSeen)}</small></span>
      <Dot ok={a.healthy} label={a.healthy ? "Active in the last 7 days" : "Not seen for 7+ days"} />
    </li>
  );
}

export const cleanOverview = (b: string) => cleanMarkdown(b);
