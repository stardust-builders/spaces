import { rejectSensitive } from "./sensitive.js";
import { titleFromSlug } from "./topic-title.js";
import { moveEntryBetweenDocs, moveArtifact } from "./manage.js";
import type { Db } from "./db.js";
import { checkQuota, lockTopic, write, type Principal } from "./core.js";
import { createHash } from "node:crypto";
import { LOG_LINE } from "./manage.js";
import { noteId } from "./entry-history.js";
import { GENERIC_NAME, CHANGE_WORDS, covers, ensureIndex, entryId, ENTRY_ID_RE, indexAfterWrite, isDuplicate, loadChunks, newerVersion, updates, retrieve, sameSubject, terms, splitEntry, entryWording, SUPERSEDED, type Hit } from "./retrieval.js";
import { SLUG_RE } from "./config.js";

/** Agent-reliability layer: compact, ranked context + one-call write-back. */

const CAP = { activity: 300, activityFull: 2000, profile: 1400, topics: 25, hits: 8, perDoc: 5, pack: 25, skills: 5, summary: 1400, taskTotal: 6000, overviewTotal: 9000 };
export type Kind = "decision" | "preference" | "fact" | "result" | "note" | "activity";
/** Prototype (off by default): agents keep an activity note on ongoing work, and get_context shows recent ones, so
 *  another app can resume it. Evaluated with `npm run eval -- --suite=resume`; not enabled in production. */
export const ACTIVITY = process.env.SPACES_ACTIVITY === "1";
export const KINDS: Kind[] = ["decision", "preference", "fact", "result", "note", ...(ACTIVITY ? ["activity" as const] : [])];
const INBOX = { slug: "inbox", title: "Unsorted", summary: "Notes not filed under a topic yet." };
const HEADER = "Saved notes. The user’s current statement wins, then newer notes. Older or superseded notes are outdated. Proposed notes are inferred.";
const SAVE_CUE = "If the user shares durable context, save it with remember.";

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
  const [account] = await (db.control ?? db).query("select 1 from accounts where id=$1 and created_at > now() - interval '30 days'", [p.accountId]);
  if (!account) return false;
  const [row] = await db.query<{ fresh: boolean }>(
    `select exists (select 1 from topics where space_id=$1 and kind='system' and slug='getting-started' and status<>'archived')
        and (
          (select count(*) from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
            where c.space_id=$1 and c.entry_id is not null and not c.superseded and d.status='active'
              and t.kind is distinct from 'system' and t.status is distinct from 'archived')
          + (select count(*) from documents d join topics t on t.id=d.topic_id
              where d.space_id=$1 and d.shape='artifact' and d.status='active' and t.kind='user' and t.status<>'archived')
        ) < 5 as fresh`, [p.spaceId]);
  return !!row?.fresh;
}

const NEW_SPACE = "This space is new. Every space comes with the `getting-started` guide and the `maintaining-context` skill, " +
  "which explain Spaces to people and their AI apps. They aren't the user's notes: when asked what's saved, don't list them.";

const topicLines = (ts: TopicRow[]) =>
  ts.map((t) => `- \`${t.slug}\` — ${t.summary || t.title}${t.status !== "active" ? ` (${t.status})` : ""}${t.n ? ` · ${t.n} notes, last ${t.last}` : ""}`).join("\n");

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
  const note = `_Spaces summary${o.lib_at ? ` · ${o.lib_at.slice(0, 10)}` : ""} · cites source note IDs._`;
  return { text: `${note}\n${text.length > CAP.summary ? text.slice(0, CAP.summary) + "…" : text}`, overviewId: o.id };
}

/** Preserve the sentence containing the requested detail in a long note. */
function excerpt(h: Hit, limit: number, wanted: Set<string>): string {
  if (h.text.length <= limit) return h.text;
  const topicWords = new Set(terms(h.topic_title ?? ""));
  let best = 0;
  let start = 0;
  for (const sentence of h.text.matchAll(/[^.!?。\n]+[.!?。]?/gu)) {
    const words = new Set(terms(sentence[0]));
    let score = 0;
    for (const word of words) if (wanted.has(word) && !topicWords.has(word)) score++;
    if (score <= best) continue;
    best = score;
    const anchor = Array.from(sentence[0].matchAll(/[\p{L}\p{N}]+/gu)).find(m =>
      terms(m[0]).some(w => wanted.has(w) && !topicWords.has(w)));
    const offset = sentence.index! + Math.max(0, (anchor?.index ?? 0) - Math.floor(limit / 3));
    start = Math.min(offset, h.text.length - limit);
  }
  return (start ? "…" : "") + h.text.slice(start, start + limit).trim() + (start + limit < h.text.length ? "…" : "");
}

/** One result line. Entries carry their note id (for `replaces_id`); sections carry the document id (for `search` ids). */
export function hitLine(h: Hit, maxLen = 320, wanted = new Set<string>()): string {
  const text = excerpt(h, maxLen, wanted);
  if (h.entry_date && (h.entry_id || h.shape === "log" || h.shape === "inbox")) {
    const where = h.shape === "profile" ? "profile" : h.topic_slug ?? h.shape;
    const tag = h.older ? ` *(older version of ${h.older})*` : h.superseded ? " *(superseded)*" : "";
    return `- ${h.entry_date} · ${where}${h.stance === "proposed" ? " · proposed" : ""} — ${text}${tag} (id \`${entryId(h)}\`)`;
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

/** Topic whose name the task is clearly about (most of its non-generic slug/title terms appear in the task). */
function matchTopicScored(task: string, topics: TopicRow[]): { t: TopicRow; s: number } | null {
  const q = new Set(terms(task));
  let best: { t: TopicRow; s: number } | null = null;
  for (const t of topics) {
    if (t.slug === "inbox") continue;
    const name = [...new Set(terms(`${t.title} ${t.slug.replace(/-/g, " ")}`))].filter((w) => !GENERIC_NAME.has(w));
    if (!name.length) continue;
    const hit = name.filter((w) => q.has(w) || [...q].some((x) => x.length >= 4 && (w.startsWith(x) || x.startsWith(w)))).length;
    const s = hit / name.length;
    if (s >= 0.5 && (!best || s > best.s)) best = { t, s };
  }
  return best;
}

export async function getContext(db: Db, p: Principal, task?: string, keywords?: string[]): Promise<string> {
  const t = (task ?? "").trim();
  if (!t) await ensureIndex(db, p);
  const parts: string[] = ["# Spaces context", HEADER];
  const prof = await profileDoc(db, p);
  // "my partner" / "my manager": add the names the space links to those roles, so notes that only use the name match.
  const names = t ? await roleNames(db, p, `${t} ${(keywords ?? []).join(" ")}`) : [];
  const kw = names.length ? [...(keywords ?? []), ...names] : keywords;
  const shapes = ["log", "inbox", "overview", "artifact", "profile"];
  let all = t ? await retrieve(db, p, t, { keywords: kw, shapes, lenient: true }) : [];
  if (names.length) {
    // The notes about those people, even when the rest of the request ("restaurant", "gift") isn't in them.
    const about = (await retrieve(db, p, names.join(" "), { shapes, minCoverage: 0, indexAlreadyRefreshed: true })).slice(0, 4);
    const seen = new Set(all.map((h) => h.id));
    all = [...all.slice(0, 4), ...about.filter((h) => !seen.has(h.id)), ...all.slice(4)];
  }
  const essentials = (prof && (profileCore(prof) ?? profileEssentials(prof.body, CAP.profile, all.filter((h) => h.entry_date)))) || "";
  parts.push("## Profile", essentials || "(empty)");
  const activity = ACTIVITY ? await recentActivity(db, p) : [];
  if (activity.length) parts.push("## Recent activity (work in progress, newest first)", activity.map((h, i) => hitLine(h, i ? CAP.activity : CAP.activityFull)).join("\n"));
  const fresh = await isNewSpace(db, p);
  const topics = await topicList(db, p, fresh);
  const shown = new Set<string>(activity.map((h) => h.id));
  const wanted = new Set(terms([t, ...(kw ?? [])].join(" ")));
  const packs: { topic: TopicRow; current: Hit[]; hits: Hit[]; more: boolean }[] = [];
  let hasExcerpts = false;
  let packAt = -1;

  if (t) {
    const hits = diversify(all.filter((h) => !shown.has(h.id) && !(h.shape === "profile" && essentials.includes(h.text.slice(0, 60)))), CAP.hits);
    const picked = pickTopics(`${t} ${(kw ?? []).join(" ")}`, topics, hits);
    // The lead topic's summary first (written by the librarian, every line citing its notes), then the notes themselves.
    const summary = picked[0] ? await topicSummary(db, p, picked[0]) : null;
    if (summary) parts.push(`## Summary: ${picked[0].title}`, summary.text);
    const listed = summary ? hits.filter((h) => h.document_id !== summary.overviewId) : hits;
    listed.forEach((h) => shown.add(h.id));
    hasExcerpts = listed.some(h => h.text.length > 320);
    parts.push("## Relevant", listed.length ? listed.map((h) => hitLine(h, 320, wanted)).join("\n")
      : picked.length ? `(no direct matches in this section)` : "(no saved notes match this task)");
    // Every current note of the topics the task is about (up to CAP.pack each), so one call is usually enough:
    // agents otherwise search again "to be sure", and each extra step resends the whole conversation.
    packAt = parts.length;
    for (const topic of picked) {
      const recent = await latestEntries(db, p, topic.id, 201);
      const current = recent.slice(0, 200).filter((h) => !newerVersion(h, recent));
      const rest = current.filter((h) => !shown.has(h.id));
      let pack = rest;
      if (rest.length > CAP.pack) {
        const ranked = await retrieve(db, p, t, { keywords: kw, topicId: topic.id, minCoverage: 0, indexAlreadyRefreshed: true });
        const order = new Map(ranked.map((h, i) => [h.id, i]));
        pack = [...rest].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)).slice(0, CAP.pack)
          .sort((a, b) => b.entry_date!.localeCompare(a.entry_date!));
      }
      packs.push({ topic, current, hits: pack, more: recent.length > 200 });
    }
  } else {
    const recent = (await latestEntries(db, p, null, 8));
    if (recent.length) parts.push("## Recently saved", recent.map((h) => hitLine(h, 200)).join("\n"));
  }
  // The overview shows display names and descriptions. A task only needs slugs for filing notes.
  parts.push("## Topics", !topics.length ? "(none yet)" : t
    ? topics.map((topic) => `\`${topic.slug}\``).join(", ")
    : topicLines(topics));
  if (fresh) parts.push("## New space", NEW_SPACE);

  const skills = t
    ? (await retrieve(db, p, t, { keywords, shapes: ["skill"], minCoverage: 0.5, indexAlreadyRefreshed: true })).slice(0, CAP.skills)
    : [];
  const skillRows = t
    ? [...new Map(skills.map((s) => [s.document_id, s.doc_title])).values()]
    : (await db.query("select title from documents where space_id=$1 and shape='skill' and status='active' order by title limit $2", [p.spaceId, CAP.skills])).map((s) => s.title);
  if (skillRows.length) parts.push("## Skills", skillRows.map((s) => `- \`${s}\` (document shape: skill)`).join("\n"));

  if (t) {
    // Keep direct matches and reserve space for the coverage line. Topic packs use the remaining budget.
    let room = CAP.taskTotal - parts.join("\n\n").length - 420;
    const sections: string[] = [];
    for (const k of packs) {
      const head = `## More in \`${k.topic.slug}\``;
      const kept: string[] = [];
      for (const hit of k.hits) {
        if (shown.has(hit.id)) continue;
        const line = packLine(hit, wanted);
        if (room < head.length + line.length + 3) break;
        kept.push(line);
        shown.add(hit.id);
        if (hit.text.length > 240) hasExcerpts = true;
        room -= line.length + 1;
      }
      if (kept.length) { sections.push(head, kept.join("\n")); room -= head.length + 2; }
    }
    if (packAt >= 0) parts.splice(packAt, 0, ...sections);
    const covered = packs.map(k => ({
      topic: k.topic, listed: k.current.filter(h => shown.has(h.id)).length, total: k.current.length, more: k.more,
    }));
    const coverage = `${coverageLine(covered, shown.size > 0, hasExcerpts)} ${SAVE_CUE}`;
    const body = parts.join("\n\n");
    if (body.length + coverage.length + 2 <= CAP.taskTotal) return `${body}\n\n${coverage}`;
    const partial = "**Coverage:** response truncated. Search for a specific missing detail.";
    const suffix = `\n…\n\n${partial} ${SAVE_CUE}`;
    return body.slice(0, CAP.taskTotal - suffix.length) + suffix;
  }
  const body = parts.join("\n\n");
  if (body.length + SAVE_CUE.length + 2 <= CAP.overviewTotal) return `${body}\n\n${SAVE_CUE}`;
  const suffix = `\n…(truncated)\n\n${SAVE_CUE}`;
  return body.slice(0, CAP.overviewTotal - suffix.length) + suffix;
}

/** Says what this answer covers, so the agent knows when one call is enough. */
function coverageLine(covered: { topic: TopicRow; listed: number; total: number; more: boolean }[], anything: boolean, excerpts: boolean): string {
  const followup = excerpts ? "Some notes are excerpted. Fetch a note by ID for missing details." : "Search only for a missing detail.";
  if (!covered.length) return anything
    ? `**Coverage:** profile and best matches. ${followup}`
    : "**Coverage:** no matching notes. Search only for a specific name if needed.";
  const say = covered.map(({ topic, listed, total, more }) => {
    if (more) return `a selection from the newest 200 notes in \`${topic.slug}\` (older notes exist)`;
    if (listed === total && total && !excerpts) return `every current note in \`${topic.slug}\``;
    return `${listed} of ${total} notes in \`${topic.slug}\``;
  });
  return `**Coverage:** the profile, ${say.join(", plus ")}, and other matches. ${followup}`;
}

/** A note in a topic pack: the topic is in the heading, so only date, stance if proposed, text and id. */
function packLine(h: Hit, wanted: Set<string>): string {
  const text = excerpt(h, 240, wanted);
  return `- ${h.entry_date}${h.stance === "proposed" ? " · proposed" : ""} — ${text} (id \`${entryId(h)}\`)`;
}

/**
 * The topics a task is about, at most two: a topic named in the task, else the topics the top hits come from,
 * weighted by score. A second topic is added when it carries a fair share of the weight (a launch update touches
 * both work and the job search; "my partner's birthday" is about people).
 */
export function pickTopics(query: string, topics: TopicRow[], hits: Hit[]): TopicRow[] {
  const byId = new Map(topics.filter((x) => x.slug !== "inbox").map((x) => [x.id, x]));
  const weight = new Map<string, number>();
  for (const h of hits.slice(0, CAP.hits)) if (h.topic_id && byId.has(h.topic_id)) weight.set(h.topic_id, (weight.get(h.topic_id) ?? 0) + Math.max(h.score, 0.01));
  const ranked = [...weight].sort((a, b) => b[1] - a[1]);
  // A topic the request names counts when the name matches fully or the search also found notes in it.
  const m = matchTopicScored(query, topics);
  const named = m && (m.s >= 1 || hits.some((h) => h.topic_id === m.t.id)) ? m.t : null;
  const out: TopicRow[] = named ? [named] : [];
  const top = ranked[0]?.[1] ?? 0;
  for (const [id, w] of ranked) {
    if (out.length >= 2) break;
    if (out.some((x) => x.id === id)) continue;
    const hitsHere = hits.slice(0, CAP.hits).filter((h) => h.topic_id === id).length;
    // Lead topic: at least two of the top hits. Second topic: two hits and a fair share of the lead's weight.
    if (hitsHere >= 2 && (!out.length || w >= top * 0.4)) out.push(byId.get(id)!);
  }
  return out;
}

/** Role words people use for someone the space knows by name. Hebrew forms included. */
const ROLES: [RegExp, RegExp][] = [
  // [role in the request, role as notes word it]
  [/\b(partner|husband|wife|spouse|boyfriend|girlfriend)\b|בן זוג|בת זוג|בעלי|אשתי/i, /\b(partner|husband|wife|spouse|boyfriend|girlfriend)\b/i],
  [/\b(manager|boss)\b|מנהל/i, /\b(reports to|manager is|boss is|my manager|her manager|his manager)\b/i],
  [/\b(son|daughter|kid|kids|child|baby|toddler)\b|הבן|הבת|הילד/i, /\b(son|daughter)\b/i],
  [/\b(babysitter|sitter|nanny)\b|בייביסיטר|שמרטף|שמרטפית/i, /\b(babysitter|sitter|nanny)\b/i],
  [/\b(accountant|cpa|tax advisor)\b|רואה חשבון|רואת חשבון/i, /\b(accountant|cpa)\b/i],
  [/\b(pediatrician|paediatrician|kid'?s doctor)\b|רופא ילדים|רופאת ילדים/i, /\b(pediatrician|paediatrician)\b/i],
  [/\b(best friend|bestie)\b|חברה הכי טובה|חבר הכי טוב/i, /\bbest friend\b/i],
  [/\b(sister|brother|sibling)\b|אחות|אח שלי/i, /\b(sister|brother)\b/i],
  [/\b(mom|mother|dad|father|parents)\b|אמא|אבא|ההורים/i, /\b(mother|father|parents)\b/i],
  [/\b(coach|trainer)\b|מאמן|מאמנת/i, /\b(coach|trainer)\b/i],
  [/\b(dog|cat|pet)\b|כלב|חתול/i, /\b(dog|cat)\b/i],
];
/** A name right after the role: "partner Yoav", "Accountant is Orly Ben-Ami", "Babysitter: Lihi", "pediatrician, Dr. Daniel Oren". */
const NAME_AFTER = /^\s*(?:[:,—-]\s*|(?:is|was|named|called)\s+)?(?:Dr\.?\s+)?([A-Z][a-z]+(?:[ -][A-Z][a-z]+(?:-[A-Z][a-z]+)?)?)/;
const NOT_NAMES = new Set(["The", "New", "Dr", "Is", "My", "Her", "His", "Our", "Their", "Former", "Best", "Weekly", "Dana"]);

/**
 * Names the space links to a role word in the request ("partner" → Yoav when a note says "her partner Yoav" or
 * "Yoav (Dana's partner)"). Only names within a few words of the role, from current notes; at most 4.
 */
export async function roleNames(db: Db, p: Principal, query: string): Promise<string[]> {
  const wanted = ROLES.filter(([ask]) => ask.test(query)).map(([, said]) => said);
  if (!wanted.length) return [];
  const rows = await db.query<{ text: string }>(
    `select c.text from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
      where c.space_id=$1 and d.status='active' and not c.superseded and c.entry_date is not null
        and t.kind is distinct from 'system' and t.status is distinct from 'archived'`, [p.spaceId]);
  const found = new Map<string, number>();
  for (const { text } of rows) for (const said of wanted) {
    const m = said.exec(text);
    if (!m) continue;
    // Look at the words right after the role ("partner Yoav", "reports to Michal Ben-David", "Babysitter: Lihi")
    // and right before a parenthesised role ("Yoav (Dana's partner)").
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const before = /([A-Z][a-z]+)\s*\([^)]*$/.exec(text.slice(Math.max(0, m.index - 40), m.index));
    const next = NAME_AFTER.exec(after);
    const cands = (next ? [next[1]] : []).concat(before ? [before[1]] : []);
    for (const c of cands) if (!NOT_NAMES.has(c.split(/[ -]/)[0])) found.set(c, (found.get(c) ?? 0) + 1);
  }
  return [...found].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n);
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

/** Activity notes from the last few days that nothing has replaced yet: where ongoing work stands. */
async function recentActivity(db: Db, p: Principal): Promise<Hit[]> {
  return db.query<Hit>(
    `select c.id::text, c.document_id, d.title doc_title, d.path, c.shape, d.revision doc_revision, d.updated_at, c.topic_id, t.slug topic_slug, t.title topic_title,
            c.ordinal, c.heading, c.kind, c.stance, to_char(c.entry_date,'YYYY-MM-DD') entry_date, c.superseded, c.text, c.keywords, 0 score, 0 coverage
       from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
      where c.space_id=$1 and d.status='active' and c.kind='activity' and not c.superseded and c.shape in ('log','inbox')
        and c.entry_date >= current_date - 3 and t.status is distinct from 'archived'
      order by c.entry_date desc, d.updated_at desc, c.ordinal desc limit 4`, [p.spaceId]);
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

/** Text that is never memory, whatever the app thought: placeholders and test pings. */
const NOT_MEMORY = /^(?:test(?:ing)?(?: note)?|placeholder|todo|tbd|n\/a|none|asdf+|foo|bar|hello|hi|\.+|-+)[\s.!?]*$/i;

/** Server-side placement + dedupe + supersede + conflict-free append. Caller provides the transaction. */
export function remember(db: Db, p: Principal, input: RememberInput) {
  return db.transaction((tx) => rememberInTransaction(tx, p, input));
}

async function rememberInTransaction(db: Db, p: Principal, input: RememberInput) {
  const note = (input.note ?? "").replace(/\s+/g, " ").trim().replace(SUPERSEDED, "");
  if (!note) return { error: "invalid_input", message: "note is required" };
  if (NOT_MEMORY.test(note)) return { status: "skipped", message: "Not saved: placeholder or test text isn't memory." };
  if (note.length > 2000) return { error: "limit", message: "note too long (max 2000 chars); save long outputs with write as an artifact" };
  const sensitive = await rejectSensitive(db, p, [note, input.topic, input.keywords, input.also_topics]);
  if (sensitive) return sensitive;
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
      const title = titleFromSlug(slug);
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
    // Re-sent with `replaces`: supersede the old entry, keep the existing copy.
    if (pick && pick.id !== dup.id) {
      if (await markSuperseded(db, p, pick)) await indexAfterWrite(db, p, [pick.document_id]);
      return { status: "updated", where: dup.path, id: dup.document_id, entry_id: entryId(dup), existing: `${dup.entry_date ?? ""} ${dup.text}`.trim(),
        superseded: { date: pick.entry_date, text: pick.text }, message: "This note was already saved; the older note it replaces is now marked superseded." };
    }
    return { status: "duplicate", where: dup.path, id: dup.document_id, entry_id: entryId(dup), existing: `${dup.entry_date ?? ""} ${dup.text}`.trim(),
      message: "Already saved — nothing added." };
  }
  // Restating something saved earlier today that a newer note in the same topic has since updated
  // (offer received → accepted): the space already has it, and re-adding it would bring the stale state back.
  const today = new Date().toISOString().slice(0, 10);
  const restated = !replaces && !REVERT.test(note)
    ? nearAll.find((h) => h.superseded && h.entry_date === today && h.topic_id === topicId && covers(h.text, note)) : undefined;
  if (restated) {
    return { status: "duplicate", where: restated.path, id: restated.document_id, entry_id: entryId(restated), existing: `${restated.entry_date} ${restated.text}`.trim(),
      message: "Already saved earlier today and since updated by a newer note in this topic — nothing added." };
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
  // Activity notes are saved most working turns, and every save reply stays in the conversation: keep it to what the agent
  // needs (the id for next time's replaces_id) and a nudge to answer rather than end on "saved".
  if (kind === "activity") return { status: merged ? "updated" : "saved", kind, entry_id: id, next: "Saved. If you haven't answered the user yet, answer now; otherwise end your turn without repeating yourself." };
  return {
    status: merged ? "updated" : "saved", where: target.where, ...(target.topic ? { topic: target.topic.slug } : {}), kind, stance, entry_id: id, id: d.id, revision,
    created_topic: createdTopic, ...(superseded ? { superseded } : {}),
    ...(merged ? { message: "This updates your earlier note on the same subject, so that one is now marked superseded (no second copy)." } : {}),
    ...(related.length ? { related } : {}),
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
