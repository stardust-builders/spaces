import "server-only";
import type { Db } from "../../src/db";
import { agentKind, type AgentKind } from "./agents";
import { noteId } from "../../src/entry-history";
import { parseLog } from "../../src/manage";
import { entryAuthors } from "./data";

/** Which app a connection belongs to, for comparing reader and saver. Claude chat and Claude Code count as one app. */
type AppOf = (agentId: string | null | undefined) => { key: string; name: string } | null;

async function appDirectory(tx: Db): Promise<AppOf> {
  const rows = await (tx.control ?? tx).query<{ agent_id: string; client_name: string | null; display_name: string | null }>(
    "select agent_id, client_name, display_name from agents");
  const byId = new Map(rows.map((r) => [r.agent_id, r]));
  return (id) => {
    if (!id) return null;
    const row = byId.get(id);
    const kind = agentKind(id, row?.client_name ?? null);
    if (kind === "you" || kind === "spaces") return null;
    if (kind !== "generic") return { key: APP[kind].key, name: APP[kind].name };
    const name = row?.display_name || row?.client_name || null;
    return name ? { key: `other:${name.toLowerCase()}`, name } : null;
  };
}

/** Claude chat and Claude Code are one app here. */
const APP: Record<Exclude<AgentKind, "you" | "spaces" | "generic">, { key: string; name: string }> = {
  claude: { key: "claude", name: "Claude" }, "claude-code": { key: "claude", name: "Claude" }, chatgpt: { key: "chatgpt", name: "ChatGPT" },
  codex: { key: "codex", name: "Codex" },
  cursor: { key: "cursor", name: "Cursor" }, grok: { key: "grok", name: "Grok Bot" }, gemini: { key: "gemini", name: "Gemini" },
  muse: { key: "muse", name: "Muse" },
};

export interface CrossAppUse { saver: string; readers: string[]; notes: number }

/**
 * The promise, measured: notes one app saved that a different app read back this week. Reads log the note ids they
 * returned (tool_calls.response.ids, ids only, never content). Returns the saver whose notes other apps used most,
 * or null when it hasn't happened yet.
 */
export async function crossAppUse(tx: Db, days = 7): Promise<CrossAppUse | null> {
  const reads = await (tx.control ?? tx).query<{ agent_client_id: string | null; ids: string[] }>(
    `select agent_client_id, response->'ids' ids from tool_calls
      where tool in ('get_context','search') and error_code is null and at > now() - make_interval(days => $1)
        and jsonb_typeof(response->'ids') = 'array'`, [days]);
  const wanted = new Set(reads.flatMap((r) => r.ids.filter((id) => /^n_[0-9a-f]{10}$/.test(id))));
  if (!wanted.size) return null;
  const docs = await tx.query<{ id: string; body: string }>(
    `select distinct d.id, d.body from documents d join chunks c on c.document_id=d.id
      where c.entry_id = any($1::text[]) and d.shape in ('log','inbox','profile')`, [[...wanted]]);
  const authors = await entryAuthors(tx, docs.map((d) => d.id));
  const appOf = await appDirectory(tx);
  const savedBy = new Map<string, { key: string; name: string }>();
  for (const doc of docs) {
    for (const entry of parseLog(doc.body)) {
      const id = noteId(doc.id, entry);
      if (!wanted.has(id)) continue;
      const app = appOf(authors.get(doc.id)?.get(`${entry.date}|${entry.kind}|${entry.text}`)?.agent);
      if (app) savedBy.set(id, app);
    }
  }
  const bySaver = new Map<string, { name: string; notes: Set<string>; readers: Map<string, string> }>();
  for (const read of reads) {
    const reader = appOf(read.agent_client_id);
    if (!reader) continue;
    for (const id of read.ids) {
      const saver = savedBy.get(id);
      if (!saver || saver.key === reader.key) continue;
      const s = bySaver.get(saver.key) ?? { name: saver.name, notes: new Set(), readers: new Map() };
      s.notes.add(id);
      s.readers.set(reader.key, reader.name);
      bySaver.set(saver.key, s);
    }
  }
  const top = [...bySaver.values()].sort((a, b) => b.notes.size - a.notes.size)[0];
  return top ? { saver: top.name, readers: [...top.readers.values()], notes: top.notes.size } : null;
}

/** Topics with a current activity note (work in progress another app can pick up) from the last week. */
export async function topicsInProgress(tx: Db, days = 7): Promise<Set<string>> {
  const rows = await tx.query<{ slug: string }>(
    `select distinct t.slug from chunks c join topics t on t.id=c.topic_id
      where c.kind='activity' and not c.superseded and c.entry_date > current_date - $1::int`, [days]);
  return new Set(rows.map((r) => r.slug));
}

/** "ChatGPT used 6 of Claude's notes this week" / "ChatGPT and Grok used one of Claude's notes this week". */
export function crossAppLine(use: CrossAppUse): string {
  const readers = use.readers.length > 2 ? `${use.readers.slice(0, -1).join(", ")} and ${use.readers.at(-1)}` : use.readers.join(" and ");
  return `${readers} used ${use.notes === 1 ? "one" : use.notes} of ${use.saver}'s notes this week`;
}

/** The app's name for a writer ("Cursor", not a connection's own name like "Cursor (laptop)"). Claude Code stays itself. */
export function appName(kind: AgentKind, fallback: string): string {
  return kind === "claude-code" ? "Claude Code" : kind in APP ? APP[kind as keyof typeof APP].name : fallback;
}

