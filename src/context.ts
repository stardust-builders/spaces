import { moveEntryBetweenDocs, moveArtifact } from "./manage.js";
import type { Db } from "./db.js";
import { checkQuota, lockTopic, write, type Principal } from "./core.js";
import { createHash } from "node:crypto";
import { LOG_LINE } from "./manage.js";
import { noteId } from "./entry-history.js";
import { CHANGE_WORDS, covers, ensureIndex, entryId, ENTRY_ID_RE, indexAfterWrite, isDuplicate, loadChunks, newerVersion, updates, retrieve, sameSubject, terms, splitEntry, entryWording, SUPERSEDED, type Hit } from "./retrieval.js";
import { SLUG_RE } from "./config.js";
import { IMPORT_ASK, IMPORT_STEPS } from "./rules.js";

/** Agent-reliability layer: compact, ranked context + one-call write-back. */

export const FOOTER = "— Spaces: learned something durable (decision, preference, fact, result)? call `remember`.";
const CAP = { profile: 1400, topics: 25, hits: 8, perDoc: 5, latest: 5, skills: 5, summary: 1400, total: 6000 };
export type Kind = "decision" | "preference" | "fact" | "result" | "note";
export const KINDS: Kind[] = ["decision", "preference", "fact", "result", "note"];
const INBOX = { slug: "inbox", title: "Unsorted", summary: "Notes not filed under a topic yet." };
const HEADER = "Saved by the user's AI agents. Newest dated entry wins; *(older)* or superseded = no longer current; `proposed` = agent-inferred. What the user says now overrides this.";

/** Profile body without H1, empty sections, superseded lines; agent-remembered entries compact and newest first. */
export function profileEssentials(body: string, cap = CAP.profile, elsewhere: Hit[] = []): string {
  const out: string[] = [];
  let pending: string | null = null;
  let remembered: { id: string; document_id: string; ordinal: number; topic_id: null; entry_date: string | null; superseded: boolean; text: string; line: string }[] | null = null;
  const flushRemembered = () => {
    // Newest first; drop preferences a later entry explicitly changed (e.g. aisle seat → window seat).
    if (remembered?.length) out.push(...remembered.filter((r) => !r.entry_date || (!newerVersion(r, remembered!) && !elsewhere.some((e) => e.shape !== "profile" && updates(e, r)))).reverse().map((r) => r.line));
    remembered = null;
  };
  for (const line of body.split("\n")) {
    if (/^#\s/.test(line)) continue;
    if (/^#{2,6}\s/.test(line)) { flushRemembered(); pending = line; if (/^#+\s*remembered\s*$/i.test(line)) remembered = []; continue; }
    if (!line.trim() || SUPERSEDED.test(line)) continue;
    if (pending) { out.push(pending.replace(/^#+\s*/, "**") + "**"); pending = null; }
    const e = line.match(/^- (\d{4}-\d{2}-\d{2}) · (\w+) · (\w+) — (.*)$/);
    const text = e ? splitEntry(e[4]).text : line;
    const shown = e ? `- ${text} (${e[1]}${e[2] === "proposed" ? ", proposed" : ""})` : line;
    if (remembered) remembered.push({ id: String(remembered.length), document_id: "profile", ordinal: remembered.length, topic_id: null, entry_date: e?.[1] ?? null, superseded: false, text, line: shown });
    else out.push(shown);
  }
  flushRemembered();
  const text = out.join("\n");
  return text.length > cap ? text.slice(0, cap) + "…" : text;
}

async function profileDoc(db: Db, p: Principal) {
  const [d] = await db.query("select id, body, metadata from documents where space_id=$1 and shape='profile' and status='active'", [p.spaceId]);
  return d as { id: string; body: string; metadata: any } | undefined;
}

/** A profile line with a stable id: dated entries use the note id, other lines a hash of their text. */
export function profileLines(docId: string, body: string): { id: string; date: string | null; text: string; section: string | null }[] {
  const out: { id: string; date: string | null; text: string; section: string | null }[] = [];
  let section: string | null = null;
  for (const line of body.split("\n")) {
    const h = line.match(/^#{2,6}\s+(.*)$/);
    if (h) { section = h[1].trim(); continue; }
    if (/^#\s/.test(line) || !line.trim()) continue;
    const e = line.match(LOG_LINE);
    if (e) {
      const w = entryWording(e[4]);
      if (!w.superseded) out.push({ id: noteId(docId, { index: 0, line, date: e[1], stance: e[2] as any, kind: e[3], text: e[4] }), date: e[1], text: w.text, section });
      continue;
    }
    const text = line.replace(/^\s*[-*]\s+/, "").trim();
    if (text && !/\(superseded(?: \d{4}-\d{2}-\d{2})?\)\s*$/.test(text)) out.push({ id: staticId(text), date: null, text, section });
  }
  return out;
}
export const staticId = (text: string) => "p_" + createHash("sha256").update(text).digest("hex").slice(0, 10);

/**
 * The librarian's core profile (a few cited lines), keeping only lines that still rest on a current profile line.
 * Null when there is no core yet: callers fall back to profileEssentials. The rest of the profile reaches get_context
 * only through retrieval, when it matches the task, so the always-loaded part stays small however much is saved.
 */
export function profileCore(prof: { id: string; body: string; metadata: any } | undefined): string | null {
  const core = prof?.metadata?.librarian?.core;
  if (!Array.isArray(core) || !core.length) return null;
  const live = new Set(profileLines(prof!.id, prof!.body).map((l) => l.id));
  const kept = core.filter((l: any) => Array.isArray(l?.sources) && l.sources.some((id: string) => live.has(id))).map((l: any) => `- ${l.text}`);
  return kept.length ? kept.join("\n") : null;
}

type TopicRow = { id: string; slug: string; title: string; summary: string; status: string; n?: number; last?: string | null };
async function topicList(db: Db, p: Principal, includeSystem: boolean, limit = CAP.topics): Promise<TopicRow[]> {
  return db.query<TopicRow>(
    `select t.id, t.slug, t.title, t.summary, t.status,
            (select count(*)::int from chunks c where c.topic_id=t.id and c.entry_date is not null) n,
            (select to_char(max(c.entry_date),'YYYY-MM-DD') from chunks c where c.topic_id=t.id) last
       from topics t where t.space_id=$1 and t.status<>'archived' and t.slug<>'inbox' and (t.kind='user' or $3) order by t.updated_at desc limit $2`, [p.spaceId, limit, includeSystem]);
}

/** Call after indexing. Count each active note and artifact once. */
export async function isNewSpace(db: Db, p: Principal): Promise<boolean> {
  const [row] = await db.query<{ fresh: boolean }>(
    `select exists (select 1 from accounts where id=$1 and created_at > now() - interval '30 days')
        and exists (select 1 from topics where space_id=$2 and kind='system' and slug='getting-started' and status<>'archived')
        and (
          (select count(*) from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
            where c.space_id=$2 and c.entry_id is not null and not c.superseded and d.status='active'
              and t.kind is distinct from 'system' and t.status is distinct from 'archived')
          + (select count(*) from documents d join topics t on t.id=d.topic_id
              where d.space_id=$2 and d.shape='artifact' and d.status='active' and t.kind='user' and t.status<>'archived')
        ) < 5 as fresh`, [p.accountId, p.spaceId]);
  return !!row?.fresh;
}

const NEW_SPACE = "This space is new. Save durable facts with `remember` (one per call). Getting Started notes explain the rules: `search` with ids [\"/topics/getting-started/artifacts/for-ai-apps\"].";

/**
 * Should this app offer to bring what it already knows about the user into Spaces? Yes while the account is young
 * (30 days), this app has saved nothing to the space yet, and it has called get_context fewer than 3 times before:
 * an offer once or twice per app, never a nag. Each app gets its own offer, so every connected app can add what it knows.
 */
export async function shouldOfferImport(db: Db, p: Principal): Promise<boolean> {
  if (!p.agentClientId || /^(web|system|spaces$)/.test(p.agentClientId)) return false;
  const [row] = await db.query<{ offer: boolean }>(
    `select exists (select 1 from accounts where id=$1 and created_at > now() - interval '30 days')
        and not exists (select 1 from revisions where space_id=$2 and agent_client_id=$3 and change_kind in ('append','create','update'))
        and (select count(*) from calls where account_id=$1 and agent_id=$3 and tool='get_context' and ok) < 3 as offer`,
    [p.accountId, p.spaceId, p.agentClientId]);
  return !!row?.offer;
}

/** The one-paragraph version in the server instructions; get_context carries the full steps. */
export const IMPORT_INTRO = `This app hasn't added anything to Spaces yet. Early in this conversation, offer once: "Want me to bring what I already know about you into Spaces, so your other AI apps know it too?" If the user agrees, or says "${IMPORT_ASK}", call get_context and follow its "Bring what you already know" steps: list at most 20 durable, non-sensitive facts you already know about them, and save only the ones they approve.`;

export const IMPORT_OFFER = [
  `This app hasn't added anything to Spaces yet. If the user's message asks you to set up Spaces or to bring over what you know ("${IMPORT_ASK}"), do it now. Otherwise answer first, then offer once, in one line: "Want me to bring what I already know about you into Spaces, so your other AI apps know it too?" If they agree:`,
  ...IMPORT_STEPS.map((s, i) => `${i + 1}. ${s}`),
].join("\n");

/** The user asking an app to import ("Bring what you already know about me into Spaces"): the steps come back
 *  whenever they ask, long after the one-time offer has lapsed (older accounts, apps that already saved something). */
export const IMPORT_INTENT = /\b(bring|import|save|add|copy|move|transfer|put)\b.{0,30}\b(what|everything) you (already )?know about me\b|\b(import|bring|copy|move|transfer)\b.{0,30}\byour (memory|memories)\b.{0,30}\bspaces\b|(תביא|ייבא|תייבא|תעביר|תשמור).{0,30}(מה שאתה (כבר )?יודע עליי|כל מה שאתה יודע)/i;

export const IMPORT_ASKED = ["The user asked you to bring what you already know about them into Spaces. Do it now:",
  ...IMPORT_STEPS.map((s, i) => `${i + 1}. ${s}`)].join("\n");

const topicLines = (ts: TopicRow[]) =>
  ts.map((t) => `- \`${t.slug}\` — ${t.summary || t.title}${t.status !== "active" ? ` (${t.status})` : ""}${t.n ? ` · ${t.n} notes, last ${t.last}` : ""}`).join("\n");

/** Per-user block for MCP `instructions` (profile summary + topics), small. */
export async function userInstructions(db: Db, p: Principal): Promise<string> {
  await ensureIndex(db, p);
  const prof = await profileDoc(db, p);
  const essentials = prof ? profileCore(prof) ?? profileEssentials(prof.body, 1000) : "";
  const fresh = await isNewSpace(db, p);
  const topics = await topicList(db, p, fresh, 20);
  return [
    "## This user",
    essentials || "(profile is empty — save preferences with `remember` kind=preference)",
    "## Topics",
    topics.length ? topicLines(topics) : "(no topics yet)",
    ...(fresh ? ["## New space", NEW_SPACE] : []),
    // Sent on connect, before any tool call: apps that never call get_context still see the offer.
    ...(await shouldOfferImport(db, p) ? ["## Bring what you already know", IMPORT_INTRO] : []),
  ].join("\n");
}

/** "Current state" and "Open questions" sections of an overview body (headings included): the librarian's summary. */
export function summarySections(body: string): string {
  const out: string[] = [];
  let on = false;
  for (const line of body.split("\n")) {
    if (/^#{1,6}\s/.test(line)) on = /^##\s+(current state|open questions)\s*$/i.test(line);
    if (on) out.push(line);
  }
  return out.join("\n").trim();
}

/**
 * The librarian's summary of a topic for get_context: only lines that still cite at least one current note (a line
 * whose every source has since been superseded or removed is dropped), labeled as generated and dated.
 */
async function topicSummary(db: Db, p: Principal, topic: TopicRow): Promise<{ text: string; overviewId: string } | null> {
  const [o] = await db.query<{ id: string; body: string; lib_at: string | null }>(
    `select id, body, metadata->'librarian'->>'at' lib_at from documents
      where topic_id=$1 and space_id=$2 and shape='overview' and status='active' and metadata ? 'librarian'`, [topic.id, p.spaceId]);
  if (!o) return null;
  const live = new Set((await db.query<{ entry_id: string }>(
    "select entry_id from chunks where space_id=$1 and (topic_id=$2 or $2 = any(also_topic_ids)) and entry_id is not null and not superseded", [p.spaceId, topic.id])).map((r) => r.entry_id));
  const lines: string[] = [];
  for (const line of summarySections(o.body).split("\n")) {
    if (/^##\s/.test(line)) { lines.push(line.replace(/^##\s+/, "**") + "**"); continue; }
    const m = line.match(/^- (.*) \(((?:n_[0-9a-f]{10}(?:, )?)+)\)$/);
    if (!m) continue;
    const ids = m[2].split(", ").filter((id) => live.has(id));
    if (ids.length) lines.push(`- ${m[1]} (${ids.join(", ")})`);
  }
  // Drop headings left with nothing under them.
  const kept = lines.filter((l, i) => !l.startsWith("**") || (lines[i + 1] && !lines[i + 1].startsWith("**")));
  if (!kept.some((l) => l.startsWith("- "))) return null;
  const text = kept.join("\n");
  const note = `_Written by Spaces from this topic's notes${o.lib_at ? ` on ${o.lib_at.slice(0, 10)}` : ""}; ids are the source notes. A newer note wins._`;
  return { text: `${note}\n${text.length > CAP.summary ? text.slice(0, CAP.summary) + "…" : text}`, overviewId: o.id };
}

/** One result line. Entries carry their note id (for `replaces_id`); sections carry the document id (for `search` ids). */
export function hitLine(h: Hit, maxLen = 320): string {
  const text = h.text.length > maxLen ? h.text.slice(0, maxLen) + "…" : h.text;
  if (h.entry_date && (h.entry_id || h.shape === "log" || h.shape === "inbox")) {
    const where = h.shape === "profile" ? "profile" : h.topic_slug ?? h.shape;
    const tag = h.older ? ` *(older — see ${h.older})*` : h.superseded ? " *(superseded)*" : "";
    return `- ${h.entry_date} · ${where} · ${h.kind ?? "note"}${h.stance === "proposed" ? " · proposed" : ""} — ${text}${tag} (id \`${entryId(h)}\`)`;
  }
  const where = h.shape === "profile" ? "profile" : `${h.doc_title}${h.heading && h.heading !== h.doc_title ? ` › ${h.heading}` : ""}`;
  return `- ${where} — ${text} (id \`${h.document_id}\`)`;
}

function diversify(hits: Hit[], n: number, perDoc = CAP.perDoc): Hit[] {
  const per = new Map<string, number>(); const out: Hit[] = [];
  for (const h of hits) {
    const k = per.get(h.document_id) ?? 0;
    const cap = h.entry_id ? perDoc : 1;
    if (k >= cap && !(h.entry_id && h.older)) continue;
    per.set(h.document_id, k + 1); out.push(h); if (out.length >= n) break;
  }
  return out;
}

/** Topic whose name/summary the task is clearly about (most of its slug/title terms appear in the task). */
function matchTopic(task: string, topics: TopicRow[]): TopicRow | null {
  const q = new Set(terms(task));
  let best: { t: TopicRow; s: number } | null = null;
  for (const t of topics) {
    if (t.slug === "inbox") continue;
    const name = [...new Set(terms(`${t.title} ${t.slug.replace(/-/g, " ")}`))];
    if (!name.length) continue;
    const hit = name.filter((w) => q.has(w) || [...q].some((x) => x.length >= 4 && (w.startsWith(x) || x.startsWith(w)))).length;
    const s = hit / name.length;
    if (s >= 0.5 && (!best || s > best.s)) best = { t, s };
  }
  return best?.t ?? null;
}

export async function getContext(db: Db, p: Principal, task?: string, keywords?: string[]): Promise<string> {
  const t = (task ?? "").trim();
  if (!t) await ensureIndex(db, p);
  const parts: string[] = [`# Spaces context${t ? ` for: ${t.slice(0, 120)}` : ""}`, HEADER];
  const prof = await profileDoc(db, p);
  const all = t ? await retrieve(db, p, t, { keywords, shapes: ["log", "inbox", "overview", "artifact", "profile"] }) : [];
  const essentials = (prof && (profileCore(prof) ?? profileEssentials(prof.body, CAP.profile, all.filter((h) => h.entry_date)))) || "";
  parts.push("## Profile", essentials || "(empty)");
  const fresh = await isNewSpace(db, p);
  const topics = await topicList(db, p, fresh);
  const shown = new Set<string>();

  if (t) {
    const hits = diversify(all.filter((h) => !(h.shape === "profile" && essentials.includes(h.text.slice(0, 60)))), CAP.hits);
    hits.forEach((h) => shown.add(h.id));
    // Topic digest: a topic named in the task, else the topic most of the top hits come from.
    let topic = matchTopic(`${t} ${(keywords ?? []).join(" ")}`, topics);
    if (!topic) {
      const top = hits.slice(0, 4).map((h) => h.topic_id).filter(Boolean);
      const lead = top.find((id) => top.filter((x) => x === id).length >= 2);
      topic = topics.find((x) => x.id === lead && x.slug !== "inbox") ?? null;
    }
    // The topic's summary first (written by the librarian, every line citing its notes), then the notes themselves.
    const summary = topic ? await topicSummary(db, p, topic) : null;
    if (summary) parts.push(`## Summary: ${topic!.title}`, summary.text);
    const listed = summary ? hits.filter((h) => h.document_id !== summary.overviewId) : hits;
    parts.push("## Relevant", listed.length ? listed.map((h) => hitLine(h)).join("\n")
      : topic ? `(see ${topic.title} below)` : "(no saved notes match this task — if it is about the user, try `search` with other words; otherwise answer normally)");
    if (topic) {
      const recent = await latestEntries(db, p, topic.id, 40);
      const entries = (await retrieve(db, p, `${topic.title} ${topic.slug.replace(/-/g, " ")}`, { topicId: topic.id, minCoverage: 0, indexAlreadyRefreshed: true }))
        .concat(recent.slice(0, 12));
      // "Latest" means current: skip entries a later entry in the topic updates (e.g. "on hold" → "accepted the offer").
      const latest = [...new Map(entries.map((h) => [h.id, h])).values()]
        .filter((h) => (h.entry_id || h.shape === "log" || h.shape === "inbox") && h.entry_date && !h.superseded && !h.older && !shown.has(h.id) && !newerVersion(h, recent))
        .sort((a, b) => b.entry_date!.localeCompare(a.entry_date!)).slice(0, CAP.latest);
      if (latest.length) parts.push(`## Latest in ${topic.title} (\`${topic.slug}\`)`, latest.map((h) => hitLine(h, 240)).join("\n"));
    }
  } else {
    const recent = (await latestEntries(db, p, null, 8));
    if (recent.length) parts.push("## Recently saved", recent.map((h) => hitLine(h, 200)).join("\n"));
  }
  parts.push("## Topics", topics.length ? topicLines(topics) : "(none yet)");
  if (fresh) parts.push("## New space", NEW_SPACE);
  if (IMPORT_INTENT.test(`${t} ${(keywords ?? []).join(" ")}`)) parts.push("## Bring what you already know", IMPORT_ASKED);
  else if (await shouldOfferImport(db, p)) parts.push("## Bring what you already know", IMPORT_OFFER);

  const skills = t
    ? (await retrieve(db, p, t, { keywords, shapes: ["skill"], minCoverage: 0.5, indexAlreadyRefreshed: true })).slice(0, CAP.skills)
    : [];
  const skillRows = t
    ? [...new Map(skills.map((s) => [s.document_id, s.doc_title])).values()]
    : (await db.query("select title from documents where space_id=$1 and shape='skill' and status='active' order by title limit $2", [p.spaceId, CAP.skills])).map((s) => s.title);
  if (skillRows.length) parts.push("## Skills", skillRows.map((s) => `- \`${s}\` (read with \`search\` shape=skill)`).join("\n"));

  parts.push("## Write-back", "Call `remember` for each durable decision, preference, fact or result (one per call; when it changes a note above, pass that note's id as `replaces_id`). `search` with `ids` for full text.");
  const out = parts.join("\n\n");
  return out.length > CAP.total ? out.slice(0, CAP.total) + "\n…(truncated)" : out;
}

async function latestEntries(db: Db, p: Principal, topicId: string | null, n: number): Promise<Hit[]> {
  return db.query<Hit>(
    `select c.id::text, c.document_id, d.title doc_title, d.path, c.shape, d.revision doc_revision, d.updated_at, c.topic_id, t.slug topic_slug, t.title topic_title,
            c.ordinal, c.heading, c.kind, c.stance, to_char(c.entry_date,'YYYY-MM-DD') entry_date, c.superseded, c.text, c.keywords, 0 score, 0 coverage
       from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
      where c.space_id=$1 and d.status='active' and c.entry_date is not null and not c.superseded and c.shape in ('log','inbox')
        and t.kind is distinct from 'system' and t.status is distinct from 'archived'
        and ($2::uuid is null or c.topic_id=$2 or $2 = any(c.also_topic_ids)) order by c.entry_date desc, c.id desc limit $3`, [p.spaceId, topicId, n]);
}

// ---------- remember ----------

export interface RememberInput {
  note: string; topic?: string; kind?: string; stance?: string;
  /** A few words (or date + text) of an older note this one updates or contradicts; it gets marked superseded. */
  replaces?: string;
  /** Entry id (n_…) of the older note this one updates, from get_context/search/remember. Preferred over `replaces`. */
  replaces_id?: string;
  /** Extra search terms: synonyms, translations (e.g. Hebrew/English), names. Stored with the entry, search-only. */
  keywords?: string[] | string;
  /** Up to 2 other existing topics this note is also about. It is stored once, in `topic`, and found from these too. */
  also_topics?: string[];
  /** Internal only (not in the MCP schema): ISO date to back-date the note, used by eval fixtures. */
  at?: string;
}

export type TopicRef = { id: string; slug: string; title: string };

export async function ensureLog(db: Db, p: Principal, topic: TopicRef) {
  const [log] = await db.query("select id from documents where topic_id=$1 and shape='log' and status='active'", [topic.id]);
  if (log) return log.id as string;
  const path = `/topics/${topic.slug}/log`;
  // A heading-only log has no chunks. Its first append will index the new revision.
  const headingOnly = !topic.title.includes("\n");
  const [row] = await db.query(
    `insert into documents (account_id, space_id, topic_id, shape, title, slug, path, body, indexed_revision, entry_indexed)
     values ($1,$2,$3,'log','Log','log',$4,$5,case when $6 then 1 end,$6)
     on conflict (space_id, path) do nothing returning id`,
    [p.accountId, p.spaceId, topic.id, path, `# ${topic.title} — log\n`, headingOnly]);
  if (!row) {
    const [existing] = await db.query<{ id: string }>("select id from documents where space_id=$1 and path=$2", [p.spaceId, path]);
    return existing.id;
  }
  await db.query(
    `insert into revisions (document_id, account_id, space_id, revision, title, body, status, actor_account_id, agent_client_id, stance, change_kind)
     select $1,$2,$3,1,'Log',body,'active',$2,$4,'proposed','create' from documents where id=$1 and not exists (select 1 from revisions where document_id=$1)`,
    [row.id, p.accountId, p.spaceId, p.agentClientId]);
  return row.id as string;
}

export async function ensureInbox(db: Db, p: Principal) {
  await db.query(
    `insert into topics (account_id, space_id, title, slug, summary) values ($1,$2,$3,$4,$5)
     on conflict (space_id, slug) do nothing`,
    [p.accountId, p.spaceId, INBOX.title, INBOX.slug, INBOX.summary]);
  // An archived inbox is hidden from retrieval. Avoid locking an active topic before the document locks.
  await db.query("update topics set status='active', updated_at=now() where space_id=$1 and slug=$2 and status='archived'",
    [p.spaceId, INBOX.slug]);
  const [t] = await db.query("select id, slug, title from topics where space_id=$1 and slug=$2", [p.spaceId, INBOX.slug]);
  return t as TopicRef;
}

/** Move an existing note to a user topic, the Inbox or About you. */
export async function moveNote(db: Db, p: Principal, input: { id: string; line?: string; target: string }) {
  const [source] = await db.query("select shape, topic_id, body from documents where id=$1 and space_id=$2 and status='active'", [input.id, p.spaceId]);
  if (!source || (input.line && !source.body.split("\n").includes(input.line))) return { error: "not_found" };
  if (!input.line && source.shape !== "artifact") return { error: "not_found" };
  if (input.target === "@you" && input.line) {
    const profile = await profileDoc(db, p);
    return profile ? moveEntryBetweenDocs(db, p, { id: input.id, targetId: profile.id, line: input.line }) : { error: "not_found" };
  }
  const topic = input.target === "inbox" ? await ensureInbox(db, p)
    : (await db.query<TopicRef>("select id, slug, title from topics where space_id=$1 and slug=$2 and kind='user' and status<>'archived'", [p.spaceId, input.target]))[0];
  if (!topic) return { error: "not_found" };
  if (!input.line) return moveArtifact(db, p, { id: input.id, topicId: topic.id });
  const targetId = await ensureLog(db, p, topic);
  const result = await moveEntryBetweenDocs(db, p, { id: input.id, targetId, line: input.line });
  return "error" in result ? result : { ...result, id: targetId };
}

const GENERIC_SLUG = new Set(["app", "project", "projects", "plan", "plans", "notes", "misc", "stuff", "general", "my", "the", "and", "to", "of", "for", "with", "new", "info", "other"]);
const slugWords = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !GENERIC_SLUG.has(w)).map((w) => terms(w)[0] ?? w));

/** An existing topic the agent most likely meant by `slug` (trip-to-japan → japan-trip, renovation → kitchen-renovation). */
async function similarTopic(db: Db, p: Principal, slug: string): Promise<TopicRef | null> {
  const topics = await db.query<TopicRef & { summary: string }>("select id, slug, title, summary from topics where space_id=$1 and status<>'archived' and slug<>'inbox' and kind='user'", [p.spaceId]);
  const want = slugWords(slug.replace(/-/g, " "));
  let best: { t: TopicRef; s: number } | null = null;
  for (const t of topics) {
    const have = slugWords(`${t.slug.replace(/-/g, " ")} ${t.title}`);
    let n = 0; for (const w of want) if (have.has(w)) n++;
    if (!n) continue;
    const nums = (x: Set<string>) => [...x].filter((w) => /\d/.test(w)).sort().join();
    if (nums(want) !== nums(have)) continue; // q3-launch ≠ q4-launch, trip-2026 ≠ trip-2027
    const s = n / Math.min(want.size, have.size) + n / (want.size + have.size - n);
    if (n / Math.min(want.size, have.size) >= 0.5 && (!best || s > best.s)) best = { t, s };
  }
  return best?.t ?? (await topicMentioning(db, p, topics, want));
}

/**
 * A slug that names something only one topic talks about (ritma → side-project-app, whose notes say "Ritma";
 * kia-niro → car): reuse that topic. The topic must mention at least half of the slug's words and clearly
 * dominate (3x the mentions of any other topic), so generic words like "budget" never match.
 */
async function topicMentioning(db: Db, p: Principal, topics: (TopicRef & { summary: string })[], want: Set<string>): Promise<TopicRef | null> {
  const words = [...want].filter((w) => w.length >= 3 && !/\d/.test(w));
  if (!words.length || words.length < want.size / 2) return null;
  const rows = await loadChunks(db, p, { shapes: ["log", "overview", "artifact"] });
  const count = new Map<string, Map<string, number>>();
  const add = (topicId: string, text: string, by: number) => {
    const ts = new Set(terms(text));
    for (const w of words) if (ts.has(w)) { const m = count.get(topicId) ?? new Map(); m.set(w, (m.get(w) ?? 0) + by); count.set(topicId, m); }
  };
  for (const r of rows) if (r.topic_id && !r.superseded) add(r.topic_id, `${r.text} ${r.keywords ?? ""}`, 1);
  for (const t of topics) add(t.id, `${t.title} ${t.summary ?? ""}`, 2);
  const ranked = topics.filter((t) => count.has(t.id)).map((t) => {
    const m = count.get(t.id)!;
    return { t, words: m.size, total: [...m.values()].reduce((a, b) => a + b, 0) };
  }).sort((a, b) => b.words - a.words || b.total - a.total);
  const [a, b] = ranked;
  if (!a || a.total < 2 || a.words < Math.ceil(words.length / 2) || (b && b.total * 3 > a.total)) return null;
  return { id: a.t.id, slug: a.t.slug, title: a.t.title };
}

/** Route a note without a topic: score topics by their name/summary and by the note's similarity to their entries.
 *  Only a clear winner is used (eval: misfiles 27% → 13%); anything less waits in Unsorted for the librarian. */
async function routeTopic(db: Db, p: Principal, note: string): Promise<TopicRef | null> {
  const topics = await db.query<TopicRef & { summary: string }>("select id, slug, title, summary from topics where space_id=$1 and status<>'archived' and slug<>'inbox' and kind='user'", [p.spaceId]);
  if (!topics.length) return null;
  const hits = await retrieve(db, p, note, { shapes: ["log", "overview", "artifact"], minCoverage: 0.15, lexicalOnly: true });
  const score = new Map<string, number[]>();
  for (const h of hits) if (h.topic_id) { const a = score.get(h.topic_id) ?? []; if (a.length < 3) a.push(h.score * h.coverage); score.set(h.topic_id, a); }
  const nt = new Set(terms(note));
  const ranked = topics.map((t) => {
    const name = [...new Set(terms(`${t.title} ${t.slug.replace(/-/g, " ")} ${t.summary ?? ""}`))];
    const meta = name.filter((w) => nt.has(w)).length;
    const content = (score.get(t.id) ?? []).reduce((a, b) => a + b, 0);
    return { t, s: content + meta * 0.6 };
  }).sort((a, b) => b.s - a.s);
  const [a, b] = ranked;
  if (!a || a.s < 1.0 || (b && a.s < b.s * 1.5)) return null;
  return a.t;
}

/**
 * Related topics for a note (life doesn't fit one folder): existing topics only, at most 2, never the note's own topic.
 * A slug that doesn't exist resolves to a clearly similar topic or is left out (and said so); it never creates a topic.
 */
async function alsoTopics(db: Db, p: Principal, wanted: string[] | undefined, own: string | undefined, notes: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const raw of (Array.isArray(wanted) ? wanted : []).slice(0, 4)) {
    const slug = String(raw).trim().toLowerCase().replace(/[\s_]+/g, "-");
    if (!slug || slug === own || slug === "profile" || slug === "inbox" || out.includes(slug)) continue;
    const [t] = await db.query<{ slug: string }>(
      "select slug from topics where space_id=$1 and slug=$2 and status<>'archived' and kind='user'", [p.spaceId, slug]);
    const found = t?.slug ?? (await similarTopic(db, p, slug))?.slug;
    if (!found || found === own || out.includes(found)) { if (!found) notes.push(`also_topics: no topic '${slug}', not linked`); continue; }
    out.push(found);
    if (out.length === 2) break;
  }
  return out;
}

/** A card number: 13–19 digits (spaces or dashes allowed) that pass the Luhn check. */
function hasCardNumber(text: string): boolean {
  for (const m of text.matchAll(/\b\d(?:[ -]?\d){12,18}\b/g)) {
    const digits = m[0].replace(/\D/g, "");
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits[digits.length - 1 - i]);
      if (i % 2) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

const SECRET = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:sk-[A-Za-z0-9_-]{20,}|sk_(?:live|test)_\w{16,}|gh[pousr]_\w{30,}|github_pat_\w{20,}|xox[abpr]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|spc_\w{16,})/,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/,
  /\b(?:password|passcode|passwd|pin(?: code)?)\s*(?:is|:|=)\s*\S+/i,
  /(?:סיסמה|סיסמא)\s*(?:היא|:|=)\s*\S+/,
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}\b/,
  /\b\d{3}-\d{2}-\d{4}\b/,
];

/** A safety net under the agent rules: notes holding a password, key, card, IBAN or social security number are refused.
 *  It matters most for imports, where an app saves many notes at once from what it already knows. */
export const looksSecret = (text: string) => hasCardNumber(text) || SECRET.some((re) => re.test(text));

/** Server-side placement + dedupe + supersede + conflict-free append. Caller provides the transaction. */
export function remember(db: Db, p: Principal, input: RememberInput) {
  return db.transaction((tx) => rememberInTransaction(tx, p, input));
}

async function rememberInTransaction(db: Db, p: Principal, input: RememberInput) {
  const note = (input.note ?? "").replace(/\s+/g, " ").trim().replace(SUPERSEDED, "");
  if (!note) return { error: "invalid_input", message: "note is required" };
  if (note.length > 2000) return { error: "limit", message: "note too long (max 2000 chars); save long outputs with write as an artifact" };
  if (looksSecret(note)) return { error: "sensitive", message: "Not saved: this looks like a password, key, card or account number, and Spaces never stores those. Save the fact without the secret, or skip it." };
  const kind: Kind = KINDS.includes(input.kind as Kind) ? (input.kind as Kind) : "note";
  const stance = input.stance === "confirmed" ? "confirmed" : "proposed";
  const kw = (Array.isArray(input.keywords) ? input.keywords : (input.keywords ?? "").split(/[,;]/)).map((k) => String(k).replace(/[()\n]/g, " ").trim()).filter(Boolean).slice(0, 12);
  const quota = await checkQuota(db, p);
  if (quota) return quota;
  let slug = input.topic ? input.topic.trim().toLowerCase().replace(/[\s_]+/g, "-") : null;
  // Lock the requested slug before taking document row locks.
  if (slug && slug.length <= 60 && SLUG_RE.test(slug)) await lockTopic(db, p, slug);
  const notes: string[] = [];
  const replacesId = input.replaces_id?.trim() || null;
  const replacesText = input.replaces?.trim() || null;
  const replaces = [replacesId, replacesText].filter(Boolean).join(" ") || null;
  // The id wins; the free-text `replaces` is the fallback when there is no id or it matches nothing.
  let old = replacesId ? await findReplaced(db, p, note, replacesId) : [];
  if (!old.length && replacesText) old = await findReplaced(db, p, note, replacesText);

  let target: { docId: string; where: string; topic?: TopicRef } | null = null;
  let createdTopic = false;
  // A slug the librarian merged away resolves to the topic it was merged into (agents may still remember the old one).
  let [explicit] = slug ? await db.query<TopicRef & { kind: string; status: string; merged_into: string | null }>(
    "select id, slug, title, kind, status, merged_into from topics where space_id=$1 and slug=$2", [p.spaceId, slug]) : [];
  if (explicit?.merged_into) {
    const [into] = await db.query<TopicRef & { kind: string; status: string; merged_into: string | null }>(
      "select id, slug, title, kind, status, merged_into from topics where id=$1 and space_id=$2 and status<>'archived'", [explicit.merged_into, p.spaceId]);
    if (into) { notes.push(`topic '${slug}' was merged into '${into.slug}'`); explicit = into; slug = into.slug; }
  }
  const useInbox = explicit?.kind === "system";
  // A preference about the user belongs in the profile even when the agent picked a topic: it updates a profile
  // entry (`replaces`), or the profile already holds that subject and the topic does not.
  if (!useInbox && slug && slug !== "profile" && kind === "preference" && await preferenceBelongsInProfile(db, p, note, slug, old)) {
    notes.push(`filed in the profile instead of '${slug}': it is a preference about the user (the profile holds those)`);
    slug = "profile";
  }
  if (slug && !useInbox) {
    let t: TopicRef | undefined = explicit?.slug === slug && explicit.status !== "archived" ? explicit : undefined;
    if (slug === "profile" && slug !== explicit?.slug) {
      [t] = await db.query<TopicRef>("select id, slug, title from topics where space_id=$1 and slug=$2 and status<>'archived' and kind='user'", [p.spaceId, slug]);
    }
    if (!t && slug === "profile") {
      const prof = await profileDoc(db, p);
      if (prof) target = { docId: prof.id, where: "/profile" };
    } else if (!t) {
      if (!SLUG_RE.test(slug) || slug.length > 60) return { error: "invalid_topic", message: "topic must be a lowercase kebab-case slug (e.g. 'kitchen-renovation'), max 60 chars" };
      const title = slug.split("-").map((w: string) => w[0].toUpperCase() + w.slice(1)).join(" ");
      t = (await similarTopic(db, p, slug)) ?? undefined;
      if (t) notes.push(`topic '${slug}' not found; used similar existing topic '${t.slug}'`);
      else {
        const res = await write(db, p, { stance: "proposed", shape: "overview", confirm_create: true,
          create_topic: { title, slug, summary: "", confirm: true },
          fields: { title, body: `# ${title}\n` } });
        if ("error" in res) {
          // Automatic Inbox routing can create this slug through its own upsert.
          if (slug !== INBOX.slug || res.error !== "path_collision") return res;
          [t] = await db.query<TopicRef>(
            "select id, slug, title from topics where space_id=$1 and slug=$2 and status<>'archived' and kind='user'", [p.spaceId, slug]);
          if (!t) return res;
        } else {
          t = { id: res.topic_id!, slug, title };
          createdTopic = true;
        }
      }
    }
    if (t) target = { docId: await ensureLog(db, p, t), where: `/topics/${t.slug}/log`, topic: t };
  }
  if (!target && !useInbox && kind === "preference") {
    const prof = await profileDoc(db, p);
    if (prof) target = { docId: prof.id, where: "/profile" };
  }
  if (!target && !useInbox) {
    const t = await routeTopic(db, p, note);
    if (t) target = { docId: await ensureLog(db, p, t), where: `/topics/${t.slug}/log`, topic: t };
  }
  if (!target) {
    const t = await ensureInbox(db, p);
    target = { docId: await ensureLog(db, p, t), where: `/topics/${t.slug}/log`, topic: t };
  }
  const topicId = target.topic?.id ?? null;
  // Prefer the replaced entry in the note's own topic, then the one sharing most words with the note.
  const pick = old.sort((a, b) => Number(b.topic_id === topicId) - Number(a.topic_id === topicId))[0] ?? null;

  // Dedupe against the closest existing entries anywhere in the space: a restatement, or a note that adds nothing
  // to an existing one, is not saved again.
  const nearAll = await retrieve(db, p, note, { shapes: ["log", "inbox", "profile"], minCoverage: 0.4, lexicalOnly: true });
  const near = nearAll.slice(0, 8);
  const dup = near.find((h) => !h.superseded && (isDuplicate(note, h.text) || covers(h.text, note)));
  if (dup) {
    // Re-sent with `replaces` (as the `related` hint suggests): supersede the old entry, keep the existing copy.
    if (pick && pick.id !== dup.id) {
      if (await markSuperseded(db, p, pick)) await indexAfterWrite(db, p, [pick.document_id]);
      return { status: "updated", where: dup.path, id: dup.document_id, entry_id: entryId(dup), existing: `${dup.entry_date ?? ""} ${dup.text}`.trim(),
        superseded: { date: pick.entry_date, text: pick.text }, message: "This note was already saved; the older note it replaces is now marked superseded. Nothing else to do." };
    }
    return { status: "duplicate", where: dup.path, id: dup.document_id, entry_id: entryId(dup), existing: `${dup.entry_date ?? ""} ${dup.text}`.trim(),
      message: "Already saved — nothing added. To record a change later, call remember with the new state and replaces_id=<entry_id>." };
  }
  // Restating something saved earlier today that a newer note in the same topic has since updated
  // (offer received → accepted): the space already has it, and re-adding it would bring the stale state back.
  const today = new Date().toISOString().slice(0, 10);
  const restated = !replaces && !REVERT.test(note)
    ? nearAll.find((h) => h.superseded && h.entry_date === today && h.topic_id === topicId && covers(h.text, note)) : undefined;
  if (restated) {
    return { status: "duplicate", where: restated.path, id: restated.document_id, entry_id: entryId(restated), existing: `${restated.entry_date} ${restated.text}`.trim(),
      message: "Already saved earlier today and since updated by a newer note in this topic — nothing added. Pass replaces_id=<entry_id> only when the state actually changes." };
  }

  // Supersede: explicit `replaces`; else merge a note this one fully contains (same document, e.g. an earlier
  // version from this conversation that the agent extended instead of passing `replaces`).
  let superseded: { date: string | null; text: string; entry_id: string } | null = null;
  let merged = false;
  const changed = new Set([target.docId]);
  if (pick) {
    await db.query("select id from documents where id=any($1::uuid[]) order by id for no key update",
      [[target.docId, pick.document_id]]);
    if (await markSuperseded(db, p, pick)) changed.add(pick.document_id);
    superseded = { date: pick.entry_date, text: pick.text, entry_id: entryId(pick) };
  } else {
    if (replaces) notes.push("replaces: no matching older note found; saved without superseding");
    const contained = near.find((h) => h.entry_date && !h.superseded && h.document_id === target!.docId && covers(note, h.text));
    // A reversal shares few words with what it reverses, so look further down this topic's entries for it.
    const pool = REVERSAL.test(note) && topicId
      ? [...near, ...(await retrieve(db, p, note, { shapes: ["log", "inbox"], topicId, minCoverage: 0.15, lexicalOnly: true })).filter((h) => !near.some((x) => x.id === h.id)).slice(0, 8)]
      : near;
    const subs = contained ? [contained] : await earlierVersionsBySameAgent(db, p, note, pool.filter((h) => h.document_id === target!.docId), today);
    for (const sub of subs) await markSuperseded(db, p, sub);
    if (subs.length) { superseded = { date: subs[0].entry_date, text: subs[0].text, entry_id: entryId(subs[0]) }; merged = true; }
  }

  const day = input.at && !isNaN(Date.parse(input.at)) ? new Date(input.at).toISOString().slice(0, 10) : today;
  const also = await alsoTopics(db, p, input.also_topics, target.topic?.slug, notes);
  const line = `- ${day} · ${stance} · ${kind} — ${note}${also.length ? ` (also: ${also.join(", ")})` : ""}${kw.length ? ` (keywords: ${kw.join(", ")})` : ""}`;
  // Row lock makes the append conflict-free: concurrent remembers serialize instead of failing.
  const [d] = await db.query("select id, body, revision, title, summary, status, metadata from documents where id=$1 for no key update", [target.docId]);
  const body = target.where === "/profile" ? appendToSection(d.body, "Remembered", line) : `${d.body.replace(/\s+$/, "")}\n${line}\n`;
  const revision = d.revision + 1;
  await saveRevision(db, p, d, body, revision, stance);
  if (target.topic) await db.query("update topics set updated_at=now() where space_id=$1 and id=$2", [p.spaceId, target.topic.id]);
  await indexAfterWrite(db, p, [...changed]);
  const id = entryId({ document_id: d.id, entry_date: day, text: note });

  // Related older notes on the same subject (possible updates the agent can confirm with `replaces`).
  const related = superseded ? [] : near.filter((h) => h.entry_date && !h.superseded && h.topic_id === topicId && sameSubject(note, h.text)).slice(0, 3)
    .map((h) => ({ entry_id: entryId(h), date: h.entry_date, text: h.text.slice(0, 160) }));
  return {
    status: merged ? "updated" : "saved", where: target.where, ...(target.topic ? { topic: target.topic.slug } : {}), kind, stance, entry_id: id, id: d.id, revision,
    created_topic: createdTopic, ...(superseded ? { superseded } : {}),
    ...(merged ? { message: "This updates your earlier note on the same subject, so that one is now marked superseded (no second copy)." } : {}),
    ...(related.length ? { related, hint: "If this note changes one of these, call remember again with the same note and replaces_id=<its entry_id> (no copy is added)." }
      : { hint: `If this changes later in the conversation (e.g. decided, accepted, new date), save the new state with replaces_id="${id}" instead of a second copy.` }),
    ...(also.length ? { also_topics: also } : {}),
    ...(notes.length ? { notes } : {}),
  };
}

/** An open state that a later note is expected to resolve ("not yet decided", "outcome not recorded yet"). */
const PENDING = /\b(not yet|yet to|pending|tbd|to be (decided|confirmed|determined)|undecided|not (been )?recorded|awaiting|waiting (for|on)|will (update|confirm|decide))\b|עוד לא|טרם|ממתינ/i;

/**
 * Earlier versions of this note saved by the same agent earlier today (within a few hours, same document, same
 * subject) that the agent forgot to pass as `replaces`: a pending note ("not yet decided") now resolved, or a note
 * this one explicitly changes ("updated", "accepted", "moved to"). Different facts about the same people/places
 * (the yogurt result vs. the next follow-up date) have neither marker and are kept.
 */
async function earlierVersionsBySameAgent(db: Db, p: Principal, note: string, cands: Hit[], today: string): Promise<Hit[]> {
  if (!p.agentClientId) return [];
  const resolves = !PENDING.test(note), changes = CHANGE_WORDS.test(note);
  if (!resolves && !changes) return [];
  // An explicit reversal ("no longer", "changed my mind") may be worded quite differently from the note it reverses
  // ("prefers Obsidian PARA" → "no longer uses PARA"): accept a looser subject match, as read-time chaining does.
  const minSubject = REVERSAL.test(note) ? 0.25 : 0.5;
  const out: Hit[] = [];
  for (const h of cands) {
    if (h.superseded || h.entry_date !== today || !sameSubject(note, h.text, minSubject)) continue;
    if (!(resolves && PENDING.test(h.text)) && !changes) continue;
    const [r] = await db.query(
      `select r.agent_client_id from revisions r left join revisions prev on prev.document_id=r.document_id and prev.revision=r.revision-1
        where r.document_id=$1 and r.created_at > now() - interval '3 hours' and strpos(r.body, $2) > 0 and (prev.body is null or strpos(prev.body, $2) = 0)
        order by r.revision limit 1`, [h.document_id, h.text]);
    if (r?.agent_client_id === p.agentClientId) out.push(h);
  }
  return out;
}

/** An explicit reversal of an earlier statement. */
const REVERSAL = /\b(no longer|changed (my|our|his|her|their) minds?|not \w+ any ?more|decided against|gave up on|stopped using|dropped)\b|כבר לא|התחרט|החלטנו שלא|הפסק/i;

/** A note restating an old state on purpose ("back to", "after all"): never treated as a stale restatement. */
const REVERT = /\b(back to|after all|again|reverted?|undo)\b|חזרנו|בכל זאת|שוב/i;

/** Entries `replaces` points at: an entry id from an earlier remember result, else the best text match. */
async function findReplaced(db: Db, p: Principal, note: string, replaces: string): Promise<Hit[]> {
  const ids = replaces.match(new RegExp(ENTRY_ID_RE.source, "g"));
  if (ids) {
    const rows = await loadChunks(db, p, { shapes: ["log", "inbox", "profile"], includeArchived: true, includeSystem: true, entryIds: ids });
    const hit = rows.filter((h) => !h.superseded && h.entry_date);
    if (hit.length) return hit;
  }
  const cands = (await retrieve(db, p, replaces, { shapes: ["log", "inbox", "profile"], minCoverage: 0.5, lexicalOnly: true })).filter((h) => !h.superseded && h.entry_date);
  // Prefer the candidate about the same subject as the new note; a vague `replaces` like "flights" must not hit
  // an unrelated entry that merely mentions the word.
  const a = new Set(terms(note));
  const overlap = (h: Hit) => terms(h.text).filter((w) => a.has(w)).length;
  return cands.filter((h) => sameSubject(note, h.text, 0.2) || (h.coverage >= 0.99 && terms(replaces).length >= 3))
    .sort((x, y) => overlap(y) - overlap(x) || y.score - x.score).slice(0, 3);
}

/** Should a kind=preference note the agent filed under `slug` go to the profile? */
async function preferenceBelongsInProfile(db: Db, p: Principal, note: string, slug: string, replaced: Hit[]): Promise<boolean> {
  if (replaced.length) return replaced[0].shape === "profile";
  const prof = await retrieve(db, p, note, { shapes: ["profile"], minCoverage: 0.2, lexicalOnly: true });
  if (!prof.some((h) => !h.superseded && sameSubject(note, h.text))) return false;
  const [t] = await db.query("select id from topics where space_id=$1 and slug=$2 and status<>'archived'", [p.spaceId, slug]);
  if (!t) return true;
  const inTopic = await retrieve(db, p, note, { shapes: ["log", "overview"], topicId: t.id, minCoverage: 0.2, lexicalOnly: true });
  return !inTopic.some((h) => !h.superseded && sameSubject(note, h.text));
}

async function saveRevision(db: Db, p: Principal, d: any, body: string, revision: number, stance: string) {
  await db.query("update documents set body=$1, revision=$2, updated_at=now() where id=$3", [body, revision, d.id]);
  await db.query(
    `insert into revisions (document_id, account_id, space_id, revision, title, body, summary, status, metadata, actor_account_id, agent_client_id, stance, change_kind)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'append')`,
    [d.id, p.accountId, p.spaceId, revision, d.title, body, d.summary, d.status, JSON.stringify(d.metadata ?? {}), p.actorAccountId, p.agentClientId, stance]);
}

/** Mark one entry line superseded in its document's Markdown (new revision). */
export async function markSuperseded(db: Db, p: Principal, h: Pick<Hit, "document_id" | "entry_date" | "text">) {
  const [d] = await db.query("select id, body, revision, title, summary, status, metadata from documents where id=$1 for no key update", [h.document_id]);
  const today = new Date().toISOString().slice(0, 10);
  let done = false;
  const body = d.body.split("\n").map((l: string) => {
    if (done || !l.startsWith(`- ${h.entry_date} `) || SUPERSEDED.test(l) || !l.includes(h.text.slice(0, 80))) return l;
    done = true; return `${l.replace(/\s+$/, "")} (superseded ${today})`;
  }).join("\n");
  if (done) await saveRevision(db, p, d, body, d.revision + 1, "proposed");
  return done;
}

function appendToSection(body: string, heading: string, line: string): string {
  const lines = body.replace(/\s+$/, "").split("\n");
  const i = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading.toLowerCase()}`);
  if (i < 0) return `${lines.join("\n")}\n\n## ${heading}\n\n${line}\n`;
  let end = lines.length;
  for (let j = i + 1; j < lines.length; j++) if (/^#{1,2}\s/.test(lines[j])) { end = j; break; }
  let k = end; while (k > i + 1 && !lines[k - 1].trim()) k--;
  lines.splice(k, 0, line);
  return lines.join("\n") + "\n";
}
