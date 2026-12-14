import "server-only";
import { displayTopicTitle } from "../../src/topic-title";
import type { Db } from "../../src/db";
import type { Principal } from "../../src/core";
import { isUuid } from "../../src/core";
import { entryHistory, noteId, type EntryRevision } from "../../src/entry-history";
import { parseLog, type LogEntry } from "../../src/manage";
import { entryWording, ensureIndex, newerVersion, retrieve, type Hit } from "../../src/retrieval";
import { agentDirectory, entryAuthors, type Who } from "./data";
import { listApps } from "./apps";
import { cleanMarkdown, displayTitle, firstLine, isBlankPage } from "./content";
import { addedRemoved } from "./diff";
import { entryTitle, noteHref, topicHref } from "./note-links";

type Instant = Date | string;
const iso = (d: Instant) => new Date(d).toISOString();
const entryDate = (day: string) => day + "T12:00:00Z";

export interface Topic {
  id: string | null; slug: string; title: string; summary: string; status: string; kind: string; updatedAt: string | null; count: number;
}

export interface NoteCard {
  id: string; slug: string; topic: string; href: string; title: string; snippet: string; at: string;
  shape: string; proposed: boolean; superseded: boolean; deleted?: boolean; who: Who;
}

interface NoteDoc {
  id: string; title: string; body: string; path: string; shape: string; revision: number; status: string;
  created_at: Instant; updated_at: Instant; saved_by: string | null; editor: string | null; stance: string;
  topic_slug: string | null; topic_title: string | null;
}

const noteDocs = `select d.id, d.title, d.body, d.path, d.shape, d.revision, d.status, d.created_at, d.updated_at,
              t.slug topic_slug, t.title topic_title, first.agent_client_id saved_by, r.agent_client_id editor, r.stance
       from documents d left join topics t on t.id=d.topic_id
       join revisions r on r.document_id=d.id and r.revision=d.revision
       join revisions first on first.document_id=d.id and first.revision=1`;

export function docFolder(doc: { shape: string; topic_slug: string | null }) {
  return doc.topic_slug ?? (doc.shape === "profile" ? "@you" : doc.shape === "inbox" ? "inbox" : doc.shape === "skill" ? "skills" : "documents");
}

const synthetic = (slug: "@you" | "inbox"): Topic => ({
  id: null, slug, title: slug === "@you" ? "About you" : "Unsorted", summary: "", status: "active", kind: "user", updatedAt: null, count: 0,
});

export async function topicDirectory(tx: Db, p: Principal) {
  await ensureIndex(tx, p);
  const rows = await tx.query(
    `select t.id, t.slug, t.title, t.summary, t.kind, t.status, t.updated_at,
            (select count(*) from chunks c where c.topic_id=t.id and c.entry_id is not null and not c.superseded)::int
            + (select count(*) from documents d where d.topic_id=t.id and d.shape='artifact' and d.status='active')::int as count
       from topics t order by t.updated_at desc, t.title`);
  const all: Topic[] = rows.map((t) => ({ ...t, updatedAt: iso(t.updated_at), title: t.slug === "inbox" ? "Unsorted" : displayTopicTitle(t.title, t.slug) }));
  const [profile] = await tx.query<{ body: string; updated_at: Instant }>("select body, updated_at from documents where shape='profile' and status='active'");
  const [inbox] = await tx.query<{ count: number; updated_at: Instant | null }>(
    `select count(c.entry_id)::int count, max(d.updated_at) updated_at from documents d
     left join chunks c on c.document_id=d.id and not c.superseded where d.shape='inbox' and d.status='active'`);
  const you = synthetic("@you");
  if (profile) {
    // Count what the list shows (the profile's notes, current ones only), the same way topic counts work.
    you.count = parseLog(profile.body).filter((entry) => !entryWording(entry.text).superseded).length;
    you.updatedAt = iso(profile.updated_at);
  }
  const inboxTopic = { ...(all.find((t) => t.slug === "inbox") ?? synthetic("inbox")) };
  inboxTopic.count += inbox.count;
  if (inbox.updated_at && (!inboxTopic.updatedAt || iso(inbox.updated_at) > inboxTopic.updatedAt)) inboxTopic.updatedAt = iso(inbox.updated_at);
  // Hands-off by default: the inbox only shows while it actually holds notes and isn't archived.
  const showInbox = inboxTopic.status !== "archived" && inboxTopic.count > 0;
  return [you, ...(showInbox ? [inboxTopic] : []), ...all.filter((t) => t.slug !== "inbox")];
}

export async function shellNotes(tx: Db, p: Principal) {
  const topics = await topicDirectory(tx, p);
  const [counts] = await tx.query(`select exists(select 1 from documents where shape='skill' and status='active') skills`);
  // Apps, not connections: Claude chat and Claude Code count once, the same as the Apps page and Home.
  const apps = await listApps(tx);
  return { topics, appCount: apps.length, hasSkills: counts.skills as boolean };
}

async function topicDocs(tx: Db, slug: string) {
  return tx.query<NoteDoc>(`${noteDocs}
     where (t.slug=$1 or ($1='@you' and d.shape='profile') or ($1='inbox' and d.shape='inbox'))
     order by d.updated_at desc`, [slug]);
}

function rowForDoc(doc: NoteDoc, who: Who): NoteCard {
  const slug = docFolder(doc);
  return {
    id: doc.id, slug, topic: slug === "@you" ? "About you" : slug === "inbox" ? "Unsorted" : (doc.topic_title && displayTopicTitle(doc.topic_title, slug)) ?? (slug === "skills" ? "Skills" : "Your space"),
    href: noteHref(slug, doc.id), title: doc.shape === "overview" ? "About this topic" : doc.shape === "profile" ? "About you" : displayTitle(doc.title, doc.body),
    snippet: firstLine(doc.body), at: iso(doc.updated_at),
    shape: doc.shape, proposed: doc.stance === "proposed", superseded: false, deleted: doc.status === "archived", who,
  };
}

function rowForEntry(doc: NoteDoc, entry: LogEntry, who: Who, at: string): NoteCard {
  const { text, superseded } = entryWording(entry.text);
  const id = noteId(doc.id, entry);
  const row = rowForDoc(doc, who);
  return { ...row, id, href: noteHref(row.slug, id), title: entryTitle(text), snippet: text, at, shape: "entry", proposed: entry.stance === "proposed", superseded };
}

const container = (doc: NoteDoc) => ["log", "inbox", "profile"].includes(doc.shape);
const newest = (a: NoteCard, b: NoteCard) => b.at.localeCompare(a.at);
const pinned = (note: NoteCard) => note.shape === "overview" || note.shape === "profile";

export async function listNotes(tx: Db, p: Principal, slug: string, directory?: Topic[]) {
  const topic = (directory ?? await topicDirectory(tx, p)).find((t) => t.slug === slug);
  if (!topic) return null;
  const docs = await topicDocs(tx, slug);
  const who = await agentDirectory(tx);
  const authors = await entryAuthors(tx, docs.filter(container).map((d) => d.id));
  const notes: NoteCard[] = [];
  for (const doc of docs) {
    if (doc.status === "archived") {
      if (doc.shape === "artifact" || doc.shape === "overview") notes.push(rowForDoc(doc, who(doc.saved_by)));
      continue;
    }
    // A topic's About page is created blank with the topic and filled once there's something to summarize; until then
    // it's not shown.
    if (doc.shape === "overview" && isBlankPage(doc.body)) continue;
    if (!container(doc) || doc.shape === "profile") notes.push(rowForDoc(doc, who(doc.saved_by)));
    if (container(doc)) {
      for (const entry of parseLog(doc.body).reverse()) {
        const author = authors.get(doc.id)?.get(`${entry.date}|${entry.kind}|${entry.text}`);
        notes.push(rowForEntry(doc, entry, who(author?.agent), author?.at ?? entryDate(entry.date)));
      }
    }
  }
  return { topic, notes: notes.sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || newest(a, b)) };
}

type SavedRevision = EntryRevision & { title: string };
const revisionsOf = (tx: Db, id: string) => tx.query<SavedRevision>(
  "select revision, title, body, change_kind, agent_client_id, created_at from revisions where document_id=$1 order by revision", [id]);

async function removedNotes(tx: Db, slug: string) {
  const docs = (await topicDocs(tx, slug)).filter((doc) => container(doc) && doc.status === "active");
  const who = await agentDirectory(tx);
  const rows = await tx.query<EntryRevision & { document_id: string; previous: string }>(
    `select cur.document_id, cur.revision, cur.body, cur.change_kind, cur.agent_client_id, cur.created_at, prev.body previous
       from revisions cur join revisions prev on prev.document_id=cur.document_id and prev.revision=cur.revision-1
      where cur.document_id=any($1::uuid[]) and cur.change_kind='delete_entry' order by cur.revision desc`, [docs.map((doc) => doc.id)]);
  const found = new Map<string, { card: NoteCard; doc: NoteDoc; entry: LogEntry; removed: number }>();
  for (const removal of rows) {
    const doc = docs.find((candidate) => candidate.id === removal.document_id)!;
    const { removed } = addedRemoved(removal.previous, removal.body);
    for (const entry of parseLog(removed.join("\n"))) {
      const card = rowForEntry(doc, entry, who(removal.agent_client_id), iso(removal.created_at));
      if (found.has(card.id) || parseLog(doc.body).some((present) => noteId(doc.id, present) === card.id)) continue;
      found.set(card.id, { card: { ...card, deleted: true }, doc, entry, removed: removal.revision });
    }
  }
  return found;
}

export async function listRemoved(tx: Db, slug: string) {
  return [...(await removedNotes(tx, slug)).values()].map(({ card }) => card).sort(newest);
}

export async function getNote(tx: Db, p: Principal, slug: string, id: string) {
  let doc: NoteDoc | undefined;
  let entry: LogEntry | undefined;
  let removed: number | undefined;
  const who = await agentDirectory(tx);
  if (isUuid(id)) {
    [doc] = await tx.query<NoteDoc>(`${noteDocs} where d.id=$1`, [id]);
    if (!doc || docFolder(doc) !== slug) return null;
  } else if (/^n_[0-9a-f]{10}$/.test(id)) {
    await ensureIndex(tx, p);
    [doc] = await tx.query<NoteDoc>(`${noteDocs} join chunks c on c.document_id=d.id where c.entry_id=$1 and c.space_id=$2 limit 1`, [id, p.spaceId]);
    if (doc && docFolder(doc) === slug) entry = parseLog(doc.body).find((row) => noteId(doc!.id, row) === id);
    if (!entry) {
      const deleted = (await removedNotes(tx, slug)).get(id);
      if (!deleted) return null;
      ({ doc, entry, removed } = deleted);
    }
  }
  if (!doc) return null;

  const revisions = await revisionsOf(tx, doc.id);
  const changes = entry ? entryHistory(entry, revisions.filter((r) => !removed || r.revision < removed)) : null;
  const first = changes?.at(-1)?.version;
  const current = changes?.[0]?.version;
  const card = entry ? rowForEntry(doc, entry, who(first?.agent_client_id), first ? iso(first.created_at) : entryDate(entry.date))
    : rowForDoc(doc, who(doc.saved_by));
  const history = changes
    ? changes.map(({ version, entry: old }) => ({ revision: version.revision, at: iso(version.created_at), who: who(version.agent_client_id),
      wording: entryWording(old.text).text, different: entryWording(old.text).text !== card.snippet }))
    : [...revisions].reverse().map((r) => ({ revision: r.revision, at: iso(r.created_at), who: who(r.agent_client_id), wording: null, different: r.revision !== doc.revision }));
  const versionChoice = entry?.stance === "confirmed" && changes?.some((change) =>
    change.version.change_kind === "confirm_entry" || change.version.change_kind === "edit_entry");
  const versioned = (line: LogEntry) => ({
    id: noteId(doc.id, line), topic_id: null, document_id: doc.id, ordinal: line.index, entry_date: line.date, ...entryWording(line.text),
  });
  const replacement = entry && card.superseded && newerVersion(versioned(entry), parseLog(doc.body).map(versioned));
  return {
    ...card, deleted: Boolean(removed) || card.deleted, removed,
    docId: doc.id, revision: doc.revision, path: doc.path, body: doc.body, entry, history, revisions,
    createdAt: entry ? card.at : iso(doc.created_at), updatedAt: current ? iso(current.created_at) : entry ? card.at : iso(doc.updated_at),
    confirmedByYou: !!versionChoice || (!entry && doc.stance === "confirmed" && doc.editor?.startsWith("web")),
    replacementHref: replacement ? noteHref(slug, replacement.id) : null,
  };
}

export type NoteDetail = NonNullable<Awaited<ReturnType<typeof getNote>>>;

export async function noteMatches(tx: Db, p: Principal, query: string, options: { relatedTo?: NoteDetail; limit?: number } = {}) {
  const related = options.relatedTo;
  const hits = await retrieve(tx, p, query, { limit: 100, shapes: ["log", "inbox", "overview", "artifact", "profile", ...(related ? [] : ["skill"])],
    ...(related ? { includeSystem: false, minCoverage: 0.15 } : {}) });
  const selected: Hit[] = [];
  const seen = new Set<string>();
  const cap = options.limit ?? 12;
  for (const hit of hits) {
    const id = hit.entry_id ?? hit.document_id;
    if (id === related?.id || seen.has(id) || hit.superseded || hit.older || (!hit.entry_id && ["log", "inbox"].includes(hit.shape))) continue;
    seen.add(id);
    selected.push(hit);
    if (selected.length >= cap) break;
  }
  if (!selected.length) return [];
  const docs = await tx.query<NoteDoc>(`${noteDocs} where d.id=any($1::uuid[])`, [[...new Set(selected.map((hit) => hit.document_id))]]);
  const authors = await entryAuthors(tx, docs.filter(container).map((d) => d.id));
  const who = await agentDirectory(tx);
  return selected.flatMap((hit) => {
    const doc = docs.find((d) => d.id === hit.document_id);
    if (!doc || (doc.shape === "overview" && isBlankPage(doc.body))) return [];
    if (!hit.entry_id) return [{ ...rowForDoc(doc, who(doc.saved_by)), snippet: hit.text }];
    const entry = parseLog(doc.body).find((row) => noteId(doc.id, row) === hit.entry_id);
    if (!entry) return [];
    const author = authors.get(doc.id)?.get(`${entry.date}|${entry.kind}|${entry.text}`);
    return [rowForEntry(doc, entry, who(author?.agent), author?.at ?? entryDate(entry.date))];
  });
}

export async function matchingTopics(tx: Db, query: string) {
  const rows = await tx.query<{ slug: string; title: string }>(
    `select slug, title from topics where status<>'archived' and (kind='user' or $2)
       and (strpos(lower(title || ' ' || summary), lower($1)) > 0 or title % $1)
     order by similarity(title,$1) desc limit 5`, [query, /\b(?:spaces|getting[ -]started)\b/i.test(query)]);
  return rows.map(({ slug, title }) => ({ id: slug, href: topicHref(slug), title: slug === "inbox" ? "Unsorted" : title }));
}

/** What to search for a note's Related list: the note's own words, never a fixed label like "About this topic".
 *  Empty when there's nothing to match on (a blank page). */
export function relatedQuery(note: NoteDetail): string {
  if (note.entry) return note.snippet;
  const body = cleanMarkdown(note.body, { dropLog: true });
  if (!body) return "";
  return `${note.shape === "overview" ? note.topic : note.title} ${firstLine(note.body)}`;
}

export function noteBody(note: NoteDetail, revision?: number) {
  const body = note.revisions.find((r) => r.revision === revision)?.body ?? note.body;
  if (note.entry) return note.snippet;
  return cleanMarkdown(body, { dropLog: true });
}
