import "server-only";
import type { Db } from "../../src/db";
import { APP_NAMES, connectedApp } from "../../src/connect-apps";
import { listAgents } from "@/lib/data";
import type { AgentKind } from "@/lib/agents";

type Row = Awaited<ReturnType<typeof listAgents>>[number];

export interface AppGroup {
  key: string;
  name: string;
  kind: AgentKind;
  agents: Row[];
  connected: Row[];
  lastSeen: string;
  active: boolean;
  quietDays: number;
  surface: string | null;
  reads7: number;
  saves7: number;
}

const KNOWN: Partial<Record<string, string>> = { cursor: "Cursor", gemini: "Gemini", grok: "Grok Bot", chatgpt: "ChatGPT", codex: "Codex" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";

/** Reads and saves per agent over the last 7 days (successful calls only). */
async function weekCounts(tx: Db): Promise<Map<string, { reads: number; saves: number }>> {
  const rows = await (tx.control ?? tx).query(
    `select agent_id,
            count(*) filter (where tool in ('get_context','search','read'))::int reads,
            count(*) filter (where tool in ('remember','write'))::int saves
       from calls where ok and agent_id is not null and ts > now() - interval '7 days' group by 1`);
  return new Map(rows.map((r: any) => [r.agent_id, { reads: r.reads, saves: r.saves }]));
}

/** One group per app (Claude chat and Claude Code merge), newest use first. */
export async function listApps(tx: Db): Promise<AppGroup[]> {
  const [agents, counts] = await Promise.all([listAgents(tx), weekCounts(tx)]);
  const groups = new Map<string, Row[]>();
  for (const a of agents) {
    let app = connectedApp(a.id, a.clientName);
    if (app === "claude-code") app = "claude";
    // Apps the connect flow doesn't list (Cursor, Gemini via other clients) still group by their real name.
    const known = app === "other" && KNOWN[a.kind] ? a.kind : null;
    const key = known ?? (app === "other" ? `other-${slug(a.name)}` : app);
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(a);
  }
  const out: AppGroup[] = [];
  for (const [key, rows] of groups) {
    const connected = rows.filter((row) => row.connected);
    const current = connected.length ? connected : rows;
    const first = current[0]!;
    const isOther = key.startsWith("other-");
    const hasCode = current.some((r) => r.kind === "claude-code");
    const hasChat = current.some((r) => r.kind !== "claude-code");
    const lastSeen = first.lastSeen;
    const age = Date.now() - new Date(lastSeen).getTime();
    out.push({
      key, name: isOther ? first.name : KNOWN[key] ?? APP_NAMES[key as keyof typeof APP_NAMES],
      kind: key === "claude" ? "claude" : first.kind, agents: rows, connected, lastSeen,
      active: age < 7 * 86400e3, quietDays: Math.floor(age / 86400e3),
      surface: key === "claude" ? (hasCode && hasChat ? "Chat and Claude Code" : hasCode ? "Claude Code" : "Chat") : null,
      reads7: rows.reduce((n, r) => n + (counts.get(r.id)?.reads ?? 0), 0),
      saves7: rows.reduce((n, r) => n + (counts.get(r.id)?.saves ?? 0), 0),
    });
  }
  return out.sort((a, b) => (a.lastSeen < b.lastSeen ? 1 : -1));
}
