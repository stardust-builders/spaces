import "server-only";
import { displayTopicTitle } from "../../src/topic-title";
import { agentHasAccess } from "../../src/app-access";
import type { Db } from "../../src/db";
import { agentLabel } from "../../src/agents";
import { STAFF_TOOL } from "../../src/staff";
import { parseLog, LOG_LINE, type LogEntry } from "../../src/manage";
import { agentKind, type AgentKind } from "./agents";
import { addedRemoved } from "./diff";
import { displayTitle, firstLine } from "./content";

/* ------------------------------------------------------------------ agents */
export interface Who { id: string | null; name: string; kind: AgentKind }
export type WhoFn = (id: string | null | undefined) => Who;

/** Friendly name + icon kind for every agent id seen in this space. */
export async function agentDirectory(tx: Db): Promise<WhoFn> {
  const rows = await (tx.control ?? tx).query("select agent_id, client_name, display_name from agents");
  const m = new Map<string, Who>(rows.map((r: any) => [r.agent_id, { id: r.agent_id, name: agentLabel(r.agent_id, r.client_name, r.display_name), kind: agentKind(r.agent_id, r.client_name) }]));
  return (id) => {
    if (!id) return { id: null, name: "Someone", kind: "generic" };
    const k = agentKind(id);
    if (k === "you") return { id, name: "You", kind: "you" };
    return m.get(id) ?? { id, name: agentLabel(id), kind: k };
  };
}

export interface AgentRow { id: string; name: string; kind: AgentKind; clientName: string | null; clientVersion: string | null; lastSeen: string; firstSeen: string | null; calls7: number; writes: number; healthy: boolean; connected: boolean }
export async function listAgents(tx: Db): Promise<AgentRow[]> {
  const rows = await (tx.control ?? tx).query(
    `select a.agent_id, a.client_name, a.client_version, a.display_name, a.last_seen, a.first_seen, ${agentHasAccess} as connected,
            (select count(*) from calls k where k.account_id=a.account_id and k.agent_id=a.agent_id and k.ts > now() - interval '7 days')::int calls7
       from agents a where a.agent_id not like 'web%' and a.agent_id not in ('system','spaces') order by a.last_seen desc`);
  const writes = new Map((await tx.query("select agent_client_id, count(*)::int n from revisions group by 1")).map(r => [r.agent_client_id,r.n]));
  return rows.map((a: any) => ({
    id: a.agent_id, name: agentLabel(a.agent_id, a.client_name, a.display_name), kind: agentKind(a.agent_id, a.client_name),
    clientName: a.client_name, clientVersion: a.client_version, lastSeen: new Date(a.last_seen).toISOString(), firstSeen: a.first_seen ? new Date(a.first_seen).toISOString() : null,
    calls7: a.calls7, writes: writes.get(a.agent_id) ?? 0, connected: a.connected, healthy: Date.now() - new Date(a.last_seen).getTime() < 7 * 86400e3,
  }));
}

/* ------------------------------------------------------------------ entry authorship */
const entryKey = (l: string) => { const m = l.match(LOG_LINE); return m ? `${m[1]}|${m[3]}|${m[4]}` : null; };

/** Who added each log entry (and when): walk the document's revisions and attribute each new entry to its revision. */
export async function entryAuthors(tx: Db, docIds: string[]): Promise<Map<string, Map<string, { agent: string | null; at: string }>>> {
  const out = new Map<string, Map<string, { agent: string | null; at: string }>>();
  if (!docIds.length) return out;
  const revs = await tx.query(
    "select document_id, revision, agent_client_id, created_at, body from revisions where document_id = any($1) order by document_id, revision", [docIds]);
  for (const r of revs) {
    let m = out.get(r.document_id);
    if (!m) out.set(r.document_id, (m = new Map()));
    for (const l of String(r.body).split("\n")) {
      const k = entryKey(l);
      if (k && !m.has(k)) m.set(k, { agent: r.agent_client_id, at: new Date(r.created_at).toISOString() });
    }
  }
  return out;
}

export interface Entry extends LogEntry { docId: string; rev: number; who: Who | null; at: string | null }
export async function entriesWithAuthors(tx: Db, who: WhoFn, doc: { id: string; revision: number; body: string }): Promise<Entry[]> {
  const authors = (await entryAuthors(tx, [doc.id])).get(doc.id);
  return parseLog(doc.body).map((e) => {
    const a = authors?.get(`${e.date}|${e.kind}|${e.text}`);
    return { ...e, docId: doc.id, rev: doc.revision, who: a ? who(a.agent) : null, at: a?.at ?? null };
  });
}

/* ------------------------------------------------------------------ review queue */
export interface ReviewEntry extends Entry { topic: string; topicSlug: string | null; place: "topic" | "profile" | "unsorted" }
export interface ReviewDoc { id: string; revision: number; title: string; shape: string; topic: string | null; topicSlug: string | null; who: Who; at: string; body: string; prev: string | null; isNew: boolean }
export interface ReviewGroup { key: string; label: string; href: string; place: ReviewEntry["place"]; entries: ReviewEntry[]; docs: ReviewDoc[] }

const PROPOSED_DOC_SQL = `d.status='active' and r.stance='proposed' and d.shape not in ('log','inbox','guide') and r.change_kind <> 'append'`;

export async function reviewCount(tx: Db): Promise<number> {
  const [r] = await tx.query(
    `select (select coalesce(sum((select count(*) from regexp_matches(body, '^- \\d{4}-\\d{2}-\\d{2} · proposed · ', 'gm'))), 0)
               from documents where status='active' and shape in ('log','profile','inbox'))::int entries,
            (select count(*) from documents d join revisions r on r.document_id=d.id and r.revision=d.revision where ${PROPOSED_DOC_SQL})::int docs`);
  return r.entries + r.docs;
}

export async function reviewQueue(tx: Db, who: WhoFn): Promise<{ groups: ReviewGroup[]; entries: ReviewEntry[]; docs: ReviewDoc[]; count: number }> {
  const logs = await tx.query(
    `select d.id, d.revision, d.body, d.shape, d.title, t.slug, t.title topic from documents d left join topics t on t.id=d.topic_id
      where d.status='active' and d.shape in ('log','profile','inbox') and d.body ~ '(^|\\n)- \\d{4}-\\d{2}-\\d{2} · proposed · '`);
  const docRows = await tx.query(
    `select d.id, d.revision, d.title, d.shape, d.body, d.updated_at, r.agent_client_id, t.slug, t.title topic,
            (select p.body from revisions p where p.document_id=d.id and p.revision=d.revision-1) prev
       from documents d join revisions r on r.document_id=d.id and r.revision=d.revision left join topics t on t.id=d.topic_id
      where ${PROPOSED_DOC_SQL} order by d.updated_at desc limit 50`);
  const authors = await entryAuthors(tx, logs.map((l: any) => l.id));
  const entries: ReviewEntry[] = [];
  for (const l of logs) {
    const place: ReviewEntry["place"] = l.shape === "profile" ? "profile" : l.shape === "inbox" || l.slug === "inbox" ? "unsorted" : "topic";
    for (const e of parseLog(l.body)) {
      if (e.stance !== "proposed") continue;
      const a = authors.get(l.id)?.get(`${e.date}|${e.kind}|${e.text}`);
      entries.push({ ...e, docId: l.id, rev: l.revision, who: a ? who(a.agent) : null, at: a?.at ?? null,
        topic: place === "profile" ? "About you" : place === "unsorted" ? "Unsorted" : l.topic ?? l.title, topicSlug: l.slug ?? null, place });
    }
  }
  entries.sort((a, b) => (b.at ?? b.date).localeCompare(a.at ?? a.date));
  const docs: ReviewDoc[] = docRows.map((d: any) => ({
    id: d.id, revision: d.revision, title: displayTitle(d.title, d.body), shape: d.shape, topic: d.shape === "profile" ? "About you" : d.topic ?? null, topicSlug: d.slug ?? null,
    who: who(d.agent_client_id), at: new Date(d.updated_at).toISOString(), body: d.body, prev: d.prev, isNew: d.revision === 1 || d.prev === null,
  }));
  const groups = new Map<string, ReviewGroup>();
  const groupOf = (key: string, label: string, href: string, place: ReviewEntry["place"]) => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, label, href, place, entries: [], docs: [] }));
    return g;
  };
  for (const e of entries) groupOf(e.place === "topic" ? `t:${e.topicSlug}` : e.place, e.topic,
    e.place === "profile" ? "/space/profile" : e.topicSlug ? `/space/topics/${e.topicSlug}` : `/space/doc/${e.docId}`, e.place).entries.push(e);
  for (const d of docs) {
    const key = d.shape === "profile" ? "profile" : d.topicSlug ? (d.topicSlug === "inbox" ? "unsorted" : `t:${d.topicSlug}`) : d.shape === "skill" ? "skills" : `d:${d.id}`;
    const label = d.shape === "profile" ? "Profile" : d.topic ?? (d.shape === "skill" ? "Skills" : d.title);
    groupOf(key, label, d.shape === "profile" ? "/space/profile" : d.topicSlug ? `/space/topics/${d.topicSlug}` : d.shape === "skill" ? "/space/skills" : `/space/doc/${d.id}`,
      key === "profile" ? "profile" : "topic").docs.push(d);
  }
  const order = (g: ReviewGroup) => g.place === "profile" ? 0 : g.place === "unsorted" ? 2 : 1;
  return { groups: [...groups.values()].sort((a, b) => order(a) - order(b)), entries, docs, count: entries.length + docs.length };
}

/* ------------------------------------------------------------------ topics */
export interface TopicCard { id: string; slug: string; title: string; status: string; summary: string; updatedAt: string; entries: number; proposed: number; artifacts: number; lastWho: Who | null; isInbox: boolean }

export async function topicCards(tx: Db, who: WhoFn, opts: { status?: "active" | "paused" | "done" | "archived" | "all" | "open" } = {}): Promise<TopicCard[]> {
  const st = opts.status ?? "open";
  const where = st === "all" ? "" : st === "open" ? "where t.status <> 'archived'" : "where t.status = $1";
  const rows = await tx.query(
    `select t.id, t.slug, t.title, t.summary, t.status, t.updated_at, o.body overview, l.body log,
            (select count(*) from documents a where a.topic_id=t.id and a.shape='artifact' and a.status='active')::int artifacts,
            (select r.agent_client_id from revisions r join documents d on d.id=r.document_id where d.topic_id=t.id order by r.created_at desc limit 1) last_agent
       from topics t
       left join documents o on o.topic_id=t.id and o.shape='overview' and o.status='active'
       left join documents l on l.topic_id=t.id and l.shape='log' and l.status='active'
      ${where} order by t.updated_at desc`, ["open", "all"].includes(st) ? [] : [st]);
  const seen = new Set<string>();
  return rows.filter((r: any) => !seen.has(r.id) && seen.add(r.id)).map((r: any) => {
    const es = r.log ? parseLog(r.log) : [];
    return {
      id: r.id, slug: r.slug, title: r.title, status: r.status, updatedAt: new Date(r.updated_at).toISOString(),
      summary: (r.summary && !/^unsorted notes/i.test(r.summary) ? r.summary : "") || (r.overview ? firstLine(r.overview) : "") || (es.find((e) => e.stance === "confirmed") ?? es[es.length - 1])?.text || "",
      entries: es.length, proposed: es.filter((e) => e.stance === "proposed").length, artifacts: r.artifacts,
      lastWho: r.last_agent ? who(r.last_agent) : null, isInbox: r.slug === "inbox",
    };
  });
}

/* ------------------------------------------------------------------ change feed */
export interface Change { key: string; at: string; who: Who; verb: string; target: string; href: string; snippet?: string; stance: string; topicSlug: string | null; /** For log lines: decision, fact, activity… */ entryKind?: string }

const KIND_VERB: Record<string, string> = { decision: "recorded a decision in", preference: "learned a preference in", fact: "noted in", result: "logged a result in", note: "noted in" };

/** Recent writes as human sentences with the content that changed. Reads are not included. */
export async function recentChanges(tx: Db, who: WhoFn, opts: { limit?: number; agent?: string; topic?: string; agentsOnly?: boolean; days?: number } = {}): Promise<Change[]> {
  const params: unknown[] = [Math.min(opts.limit ?? 20, 300) * 2];
  const cond = ["t.kind is distinct from 'system'","d.shape <> 'guide'", "coalesce(r.agent_client_id,'') <> 'system'"];
  if (opts.agent) { params.push(opts.agent); cond.push(`r.agent_client_id = $${params.length}`); }
  if (opts.topic) { params.push(opts.topic); cond.push(opts.topic === "profile" ? "d.shape='profile'" : `t.slug = $${params.length}`); if (opts.topic === "profile") params.pop(); }
  if (opts.agentsOnly) cond.push("r.agent_client_id not like 'web%'");
  if (opts.days) cond.push(`r.created_at > now() - interval '${Math.floor(opts.days)} days'`);
  const rows = await tx.query(
    `select r.document_id, r.revision, r.agent_client_id, r.stance, r.change_kind, r.created_at, r.body, r.status,
            (select p.body from revisions p where p.document_id=r.document_id and p.revision=r.revision-1) prev,
            d.title, d.shape, t.slug, t.title topic
       from revisions r join documents d on d.id=r.document_id left join topics t on t.id=d.topic_id
      where ${cond.join(" and ")} order by r.created_at desc, r.revision desc limit $1`, params);
  const out: Change[] = [];
  for (const r of rows) {
    const w = who(r.agent_client_id);
    if (r.topic && r.slug) r.topic = displayTopicTitle(r.topic, r.slug);
    const place = r.shape === "profile" ? "your profile" : r.slug === "inbox" || r.shape === "inbox" ? "Unsorted" : r.topic ?? displayTitle(r.title, r.body);
    const href = r.shape === "profile" ? "/space/profile" : r.slug && ["overview", "log"].includes(r.shape) ? `/space/topics/${r.slug}` : `/space/doc/${r.document_id}`;
    const base = { at: new Date(r.created_at).toISOString(), who: w, stance: r.stance, href, topicSlug: r.slug ?? (r.shape === "profile" ? "profile" : null) };
    const { added, removed } = addedRemoved(r.prev, r.body);
    const entryText = (l: string) => l.match(LOG_LINE)?.[4];
    const push = (verb: string, target: string, snippet?: string, n = 0) => out.push({ ...base, key: `${r.document_id}:${r.revision}:${n}`, verb, target, snippet });
    const kind = r.change_kind as string;
    if (r.agent_client_id === "librarian") {
      // Spaces tidying on its own: filing, summaries, marking outdated notes. Moves show once, where the note landed.
      if (kind === "move_out" || kind === "merge_out" || kind === "retag") continue;
      if (kind === "merge_in") { push("merged a duplicate topic into", place); if (out.length >= (opts.limit ?? 20)) break; continue; }
      if (kind === "move_in") push("filed a note in", place, added.map(entryText).find(Boolean));
      else if (kind === "summarize") push("updated the summary of", place);
      else if (kind === "append") push("marked an outdated note in", place, added.map(entryText).find(Boolean)?.replace(/\s*\(superseded[^)]*\)\s*$/, ""));
      else if (kind === "create" && r.shape === "overview") push("started the topic", place);
      else continue;
      if (out.length >= (opts.limit ?? 20)) break;
      continue;
    }
    if ((kind === "append" || kind === "create") && ["log", "inbox", "profile"].includes(r.shape)) {
      const lines = added.filter((l) => LOG_LINE.test(l));
      if (!lines.length && kind === "create") continue;
      lines.forEach((l, i) => {
        const m = l.match(LOG_LINE)!;
        const verb = r.shape === "profile" ? (m[3] === "preference" ? "learned a preference" : "added to") : r.slug === "inbox" || r.shape === "inbox" ? "saved to" : KIND_VERB[m[3]] ?? "noted in";
        push(verb, r.shape === "profile" && m[3] === "preference" ? "" : place, m[4], i);
        out[out.length - 1]!.entryKind = m[3];
      });
      if (!lines.length) push("added to", place, firstAdded(added));
    } else if (kind === "create") {
      if (r.shape === "overview") push("started the topic", place, firstLine(r.body) || undefined);
      else if (r.shape === "skill") push("added the skill", displayTitle(r.title, r.body));
      else push("saved", `“${displayTitle(r.title, r.body)}”${r.topic ? ` in ${r.topic}` : ""}`, firstLine(r.body) || undefined);
    } else if (kind === "replace_section" || kind === "replace") {
      const s = firstAdded(added);
      if (r.shape === "overview") push("updated the overview of", place, s);
      else if (r.shape === "profile") push("updated", "your profile", s);
      else push("edited", `“${displayTitle(r.title, r.body)}”`, s);
    } else if (kind === "confirm_entry") push("confirmed a note in", place, added.map(entryText).find(Boolean));
    else if (kind === "edit_entry") push("edited a note in", place, added.map(entryText).find(Boolean));
    else if (kind === "delete_entry") push("discarded a note from", place, removed.map(entryText).find(Boolean));
    else if (kind === "confirm") push("confirmed", r.shape === "overview" ? `the overview of ${place}` : r.shape === "profile" ? "your profile" : `“${displayTitle(r.title, r.body)}”`);
    else if (kind === "restore") push("restored an earlier version of", r.shape === "overview" ? place : `“${displayTitle(r.title, r.body)}”`);
    else if (kind === "meta") push(r.status === "archived" ? "archived" : "unarchived", `“${displayTitle(r.title, r.body)}”`);
    else push("updated", place);
    if (out.length >= (opts.limit ?? 20)) break;
  }
  return out.slice(0, opts.limit ?? 20);
}

function firstAdded(lines: string[]): string | undefined {
  for (const l of lines) {
    if (/^#{1,6} /.test(l) || /^\s*\|/.test(l) || /^-{3,}/.test(l) || /^_.*_$/.test(l.trim()) || /^\s*[-*]?\s*(name|uses this space for|agents|ongoing topics):/i.test(l)) continue;
    const m = l.match(LOG_LINE);
    const s = (m ? m[4] : l).replace(/^\s*([-*+]|\d+\.)\s+/, "").replace(/[*_`#>|]/g, " ").replace(/\s+/g, " ").trim();
    if (s.length > 2) return s;
  }
  return undefined;
}

/** Reads per day and agent (for the Activity page's "looked things up" lines). */
export async function readsByDay(tx: Db, who: WhoFn, days = 30, agent?: string): Promise<Map<string, { who: Who; n: number }[]>> {
  const rows = await (tx.control ?? tx).query(
    `select to_char(date_trunc('day', ts), 'YYYY-MM-DD') as day, agent_id, count(*)::int n from calls
      where ok and tool in ('get_context','search','read') and agent_id is not null and agent_id not like 'web%'
        and ts > now() - ($1 || ' days')::interval ${agent ? "and agent_id = $2" : ""} group by 1, 2 order by 1 desc, 3 desc`, agent ? [String(days), agent] : [String(days)]);
  const m = new Map<string, { who: Who; n: number }[]>();
  for (const r of rows) { const a = m.get(r.day) ?? []; a.push({ who: who(r.agent_id), n: r.n }); m.set(r.day, a); }
  return m;
}

/** Activity's access log: lookups per app over `days` (several connections of one app add up) and staff access
 *  logged by the admin CLI (src/staff.ts). Counts only, from `calls`. */
export async function accessLog(tx: Db, who: WhoFn, days = 30): Promise<{ apps: { who: Who; n: number }[]; staff: number }> {
  const rows = await (tx.control ?? tx).query(
    `select agent_id, tool = $2 as staff, count(*)::int n from calls
      where ok and ts > now() - ($1 || ' days')::interval
        and (tool = $2 or (tool in ('get_context','search','read') and agent_id is not null and agent_id not like 'web%'))
      group by 1, 2`, [String(days), STAFF_TOOL]);
  let staff = 0;
  const apps = new Map<string, { who: Who; n: number }>();
  for (const r of rows) {
    if (r.staff) { staff += r.n; continue; }
    const w = who(r.agent_id), cur = apps.get(w.name);
    if (cur) cur.n += r.n; else apps.set(w.name, { who: w, n: r.n });
  }
  return { apps: [...apps.values()].sort((x, y) => y.n - x.n), staff };
}

/* ------------------------------------------------------------------ onboarding signal */
/** Onboarded = finished the About step, or anything real exists: a connected agent or a doc beyond the seeded ones. */
export async function isOnboarded(tx: Db): Promise<boolean> {
  const [r] = await tx.query(
    `select exists(select 1 from documents where shape='profile' and metadata ? 'onboarding')
         or exists(select 1 from documents where shape not in ('guide','profile') and not (shape='skill' and slug='maintaining-context') and not (metadata ? 'seed_version')) ok`);
  return !!r?.ok || !!(await (tx.control ?? tx).query("select 1 from agents where agent_id not like 'web%' and agent_id <> 'system' limit 1")).length;
}
