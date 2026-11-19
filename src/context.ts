import type { Db } from "./db.js";
import { anyTsQuery, checkQuota, search, snippet, write, type Principal } from "./core.js";
import { SIMILARITY_THRESHOLD, SLUG_RE } from "./config.js";

/** Agent-reliability layer (v0.2): compact context + one-call write-back. */

export const FOOTER = "— Spaces: if you learn something durable (decision, preference, fact, result), call `remember`.";
const CAP = { profile: 1200, topics: 25, hits: 5, skills: 8, total: 6000 };
export type Kind = "decision" | "preference" | "fact" | "result" | "note";
export const KINDS: Kind[] = ["decision", "preference", "fact", "result", "note"];
const INBOX = { slug: "inbox", title: "Inbox", summary: "Unsorted notes from agents; triage into topics." };

/** Profile body without empty sections/headings, capped. */
export function profileEssentials(body: string, cap = CAP.profile): string {
  const out: string[] = [];
  let pending: string | null = null;
  for (const line of body.split("\n")) {
    if (/^#\s/.test(line)) continue; // drop H1 title
    if (/^#{2,6}\s/.test(line)) { pending = line; continue; }
    if (!line.trim()) continue;
    if (pending) { out.push(pending.replace(/^#+\s*/, "**") + "**"); pending = null; }
    out.push(line);
  }
  const text = out.join("\n");
  return text.length > cap ? text.slice(0, cap) + "…" : text;
}

async function profileDoc(db: Db, p: Principal) {
  const [d] = await db.query("select id, body from documents where space_id=$1 and shape='profile' and status='active'", [p.spaceId]);
  return d as { id: string; body: string } | undefined;
}

async function topicList(db: Db, p: Principal, limit = CAP.topics) {
  return db.query<{ slug: string; title: string; summary: string; status: string }>(
    "select slug, title, summary, status from topics where space_id=$1 and status<>'archived' order by updated_at desc limit $2", [p.spaceId, limit]);
}

const topicLines = (ts: { slug: string; title: string; summary: string; status: string }[]) =>
  ts.map((t) => `- \`${t.slug}\` — ${t.summary || t.title}${t.status !== "active" ? ` (${t.status})` : ""}`).join("\n");

/** Per-user block for MCP `instructions` (profile summary + topics), small. */
export async function userInstructions(db: Db, p: Principal): Promise<string> {
  const prof = await profileDoc(db, p);
  const essentials = prof ? profileEssentials(prof.body, 1000) : "";
  const topics = await topicList(db, p, 20);
  return [
    "## This user",
    essentials || "(profile is empty — save preferences with `remember` kind=preference)",
    "## Topics",
    topics.length ? topicLines(topics) : "(no topics yet)",
  ].join("\n");
}

export async function getContext(db: Db, p: Principal, task?: string): Promise<string> {
  const t = (task ?? "").trim();
  const parts: string[] = [`# Spaces context${t ? ` for: ${t.slice(0, 120)}` : ""}`];
  const prof = await profileDoc(db, p);
  parts.push("## Profile", (prof && profileEssentials(prof.body)) || "(empty)");
  const topics = await topicList(db, p);
  parts.push("## Topics", topics.length ? topicLines(topics) : "(none yet)");

  if (t) {
    const hits = (await search(db, p, { query: t, any: true, limit: CAP.hits + 3 })).results.filter((r) => r.shape !== "guide" && r.shape !== "skill").slice(0, CAP.hits);
    parts.push(`## Relevant`, hits.length ? hits.map((h) => `- **${h.title}** (${h.path}, id \`${h.id}\`): ${snippet(h.snippet, t, 180)}`).join("\n") : "(no matches — try `search` with other words)");
  } else {
    const recent = await db.query("select id, title, path, updated_at from documents where space_id=$1 and status='active' and shape in ('log','overview','artifact') order by updated_at desc limit 5", [p.spaceId]);
    if (recent.length) parts.push("## Recently updated", recent.map((r) => `- **${r.title}** (${r.path}, id \`${r.id}\`)`).join("\n"));
  }

  const tsq = t ? anyTsQuery(t) : null;
  const skills = tsq
    ? await db.query("select title, summary from documents where space_id=$1 and shape='skill' and status='active' and search @@ to_tsquery('simple',$2) order by ts_rank(search, to_tsquery('simple',$2)) desc limit $3", [p.spaceId, tsq, CAP.skills])
    : await db.query("select title, summary from documents where space_id=$1 and shape='skill' and status='active' order by title limit $2", [p.spaceId, CAP.skills]);
  if (skills.length) parts.push("## Skills", skills.map((s) => `- \`${s.title}\`: ${s.summary}`).join("\n"));

  parts.push("## Write-back", "Call `remember` with any durable decision, preference, fact or result (one note per call). Use `read` with an id for a full document.");
  const out = parts.join("\n\n");
  return out.length > CAP.total ? out.slice(0, CAP.total) + "\n…(truncated)" : out;
}

// ---------- remember ----------

export interface RememberInput {
  note: string; topic?: string; kind?: string; stance?: string;
  /** Internal only (not in the MCP schema): ISO date to back-date the note, used by eval fixtures. */
  at?: string;
}

async function ensureLog(db: Db, p: Principal, topic: { id: string; slug: string; title: string }) {
  const [log] = await db.query("select id from documents where topic_id=$1 and shape='log' and status='active'", [topic.id]);
  if (log) return log.id as string;
  const path = `/topics/${topic.slug}/log`;
  const [row] = await db.query(
    `insert into documents (account_id, space_id, topic_id, shape, title, slug, path, body) values ($1,$2,$3,'log','Log','log',$4,$5)
     on conflict (space_id, path) do update set updated_at=documents.updated_at returning id`,
    [p.accountId, p.spaceId, topic.id, path, `# ${topic.title} — log\n`]);
  await db.query(
    `insert into revisions (document_id, account_id, space_id, revision, title, body, status, actor_account_id, agent_client_id, stance, change_kind)
     select $1,$2,$3,1,'Log',body,'active',$2,$4,'proposed','create' from documents where id=$1 and not exists (select 1 from revisions where document_id=$1)`,
    [row.id, p.accountId, p.spaceId, p.agentClientId]);
  return row.id as string;
}

async function ensureInbox(db: Db, p: Principal) {
  await db.query(
    "insert into topics (account_id, space_id, title, slug, summary) values ($1,$2,$3,$4,$5) on conflict (space_id, slug) do nothing",
    [p.accountId, p.spaceId, INBOX.title, INBOX.slug, INBOX.summary]);
  const [t] = await db.query("select id, slug, title from topics where space_id=$1 and slug=$2", [p.spaceId, INBOX.slug]);
  return t as { id: string; slug: string; title: string };
}

async function bestTopic(db: Db, p: Principal, note: string) {
  const tsq = anyTsQuery(note);
  if (!tsq) return null;
  const [t] = await db.query(
    `select id, slug, title, ts_rank(v, to_tsquery('simple',$2)) r from (
       select id, slug, title, to_tsvector('simple', title || ' ' || coalesce(summary,'') || ' ' || replace(slug,'-',' ')) v
         from topics where space_id=$1 and status<>'archived' and slug<>'inbox') x
      where v @@ to_tsquery('simple',$2) order by r desc limit 1`, [p.spaceId, tsq]);
  return (t as { id: string; slug: string; title: string } | undefined) ?? null;
}

/** Server-side placement + dedupe + conflict-free append. Caller provides the transaction. */
export async function remember(db: Db, p: Principal, input: RememberInput) {
  const note = (input.note ?? "").replace(/\s+/g, " ").trim();
  if (!note) return { error: "invalid_input", message: "note is required" };
  if (note.length > 2000) return { error: "limit", message: "note too long (max 2000 chars); save long outputs with write as an artifact" };
  const kind: Kind = KINDS.includes(input.kind as Kind) ? (input.kind as Kind) : "note";
  const stance = input.stance === "confirmed" ? "confirmed" : "proposed";
  const quota = await checkQuota(db, p);
  if (quota) return quota;
  const notes: string[] = [];

  let target: { docId: string; where: string; topic?: string } | null = null;
  let createdTopic = false;
  if (input.topic) {
    const slug = input.topic.trim().toLowerCase();
    let [t] = await db.query("select id, slug, title from topics where space_id=$1 and slug=$2 and status<>'archived'", [p.spaceId, slug]);
    if (!t) {
      if (!SLUG_RE.test(slug) || slug.length > 60) return { error: "invalid_topic", message: "topic must be a lowercase kebab-case slug (e.g. 'kitchen-renovation'), max 60 chars" };
      const title = slug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
      // Near-duplicate guard: reuse a similar existing topic instead of creating a twin.
      [t] = await db.query(
        `select id, slug, title from topics where space_id=$1 and status<>'archived'
           and greatest(similarity(slug, $2), similarity(lower(title), lower($3))) > $4
         order by greatest(similarity(slug, $2), similarity(lower(title), lower($3))) desc limit 1`,
        [p.spaceId, slug, title, SIMILARITY_THRESHOLD]);
      if (t) notes.push(`topic '${slug}' not found; used similar existing topic '${t.slug}'`);
      else {
        const res: any = await write(db, p, { stance: "proposed", shape: "overview", confirm_create: true,
          create_topic: { title, slug, summary: "", confirm: true },
          fields: { title, body: `# ${title}\n\n## Current state\n\n## Open questions\n` } });
        if (res.error) return res;
        t = { id: res.topic_id, slug, title };
        createdTopic = true;
      }
    }
    target = { docId: await ensureLog(db, p, t), where: `/topics/${t.slug}/log`, topic: t.slug };
  }
  if (!target && kind === "preference") {
    const prof = await profileDoc(db, p);
    if (prof) target = { docId: prof.id, where: "/profile" };
  }
  if (!target) {
    const t = await bestTopic(db, p, note);
    if (t) target = { docId: await ensureLog(db, p, t), where: `/topics/${t.slug}/log`, topic: t.slug };
  }
  if (!target) {
    const t = await ensureInbox(db, p);
    target = { docId: await ensureLog(db, p, t), where: `/topics/${t.slug}/log`, topic: t.slug };
  }

  // Row lock makes the append conflict-free: concurrent remembers serialize instead of failing.
  const [d] = await db.query("select id, body, revision, title, summary, status, metadata from documents where id=$1 for update", [target.docId]);
  const recent = d.body.split("\n").filter((l: string) => l.startsWith("- ")).slice(-50).map((l: string) => l.replace(/^- \S+ · \w+ · \w+ — /, ""));
  if (recent.length) {
    const [dup] = await db.query("select x, similarity(x, $1) s from unnest($2::text[]) x order by s desc limit 1", [note, recent]);
    if (dup && dup.s >= 0.6) return { status: "duplicate", where: target.where, id: d.id, revision: d.revision, existing: dup.x };
  }
  const day = input.at && !isNaN(Date.parse(input.at)) ? new Date(input.at).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const line = `- ${day} · ${stance} · ${kind} — ${note}`;
  const body = target.where === "/profile" ? appendToSection(d.body, "Remembered", line) : `${d.body.replace(/\s+$/, "")}\n${line}\n`;
  const revision = d.revision + 1;
  await db.query("update documents set body=$1, revision=$2, updated_at=now() where id=$3", [body, revision, d.id]);
  await db.query(
    `insert into revisions (document_id, account_id, space_id, revision, title, body, summary, status, metadata, actor_account_id, agent_client_id, stance, change_kind)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'append')`,
    [d.id, p.accountId, p.spaceId, revision, d.title, body, d.summary, d.status, JSON.stringify(d.metadata ?? {}), p.actorAccountId, p.agentClientId, stance]);
  if (target.topic) await db.query("update topics set updated_at=now() where space_id=$1 and slug=$2", [p.spaceId, target.topic]);
  return { status: "saved", where: target.where, kind, stance, id: d.id, revision, ...(createdTopic ? { created_topic: true } : {}), ...(notes.length ? { notes } : {}) };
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
