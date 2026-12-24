import "server-only";
import { scoped } from "../../src/scope";
import { connectedApp, connectOption, type ConnectApp } from "../../src/connect-apps";
import { agentLabel } from "../../src/agents";
import { db } from "./db";
import { setupPreview } from "./setup";

const WRITES = ["remember", "write"];
const READS = ["get_context", "search", "read"];

export interface Activity {
  agents: { id: string; name: string; lastSeen: string }[];
  calls: { at: string; agent: string; agentId: string; app: ConnectApp; tool: string; ok: boolean }[];
  note?: Awaited<ReturnType<typeof setupPreview>>;
  check: { told: { agent: string; at: string } | null; asked: { agent: string; at: string } | null; done: boolean };
}

/** Live activity for the connect step: recent agent calls (RLS-scoped) and the
 *  "tell one agent, ask another" check: a successful write by agent A followed by a read from a different agent B. */
export async function activity(accountId: string, sinceIso?: string, previewApp?: ConnectApp): Promise<Activity> {
  const [sp] = await db().query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!sp) throw new Error("no space for this account");
  return scoped(db(), { accountId, spaceId: sp.id }, async (tx) => {
    const ag = await (tx.control ?? tx).query("select agent_id, client_name, display_name, last_seen from agents where agent_id not like 'web%' order by last_seen desc limit 20");
    const names = new Map<string, string>(ag.map((a: any) => [a.agent_id, agentLabel(a.agent_id, a.client_name, a.display_name)]));
    const clientNames = new Map<string, string | null>(ag.map((a) => [a.agent_id, a.client_name]));
    const name = (id: string, cn?: string | null) => names.get(id) ?? agentLabel(id, cn ?? null, null);
    const since = sinceIso && !isNaN(Date.parse(sinceIso)) ? sinceIso : new Date(Date.now() - 7 * 86400e3).toISOString();
    const calls = await (tx.control ?? tx).query(
      `select ts, agent_id, client_name, tool, ok from calls
        where agent_id is not null and agent_id not like 'web%' and tool = any($1) and ts > now() - interval '7 days'
        order by ts desc limit 15`, [[...WRITES, ...READS]]);
    const [told] = await (tx.control ?? tx).query(
      `select ts, agent_id, client_name from calls where ok and tool = any($1) and agent_id is not null and agent_id not like 'web%' and ts >= $2
        order by ts desc limit 1`, [WRITES, since]);
    const asked = told ? (await (tx.control ?? tx).query(
      `select ts, agent_id, client_name from calls where ok and tool = any($1) and agent_id is not null and agent_id not like 'web%'
         and agent_id <> $2 and ts > $3 order by ts asc limit 1`, [READS, told.agent_id, told.ts]))[0] : undefined;
    // If the latest write has no follow-up read yet, an earlier completed pair still counts.
    let pair: any = told && asked ? { told, asked } : null;
    if (!pair) {
      const [old] = await (tx.control ?? tx).query(
        `select w.ts wts, w.agent_id wa, w.client_name wc, r.ts rts, r.agent_id ra, r.client_name rc
           from calls w join lateral (select ts, agent_id, client_name from calls r where r.ok and r.tool = any($2) and r.agent_id is not null
                and r.agent_id not like 'web%' and r.agent_id <> w.agent_id and r.ts > w.ts order by r.ts limit 1) r on true
          where w.ok and w.tool = any($1) and w.agent_id is not null and w.agent_id not like 'web%' and w.ts >= $3
          order by w.ts desc limit 1`, [WRITES, READS, since]);
      if (old) pair = { told: { ts: old.wts, agent_id: old.wa, client_name: old.wc }, asked: { ts: old.rts, agent_id: old.ra, client_name: old.rc } };
    }
    const t = pair?.told ?? told;
    return {
      ...(previewApp ? { note: await setupPreview(tx, since, previewApp) } : {}),
      agents: ag.map((a: any) => ({ id: a.agent_id, name: names.get(a.agent_id)!, lastSeen: new Date(a.last_seen).toISOString() })),
      calls: calls.map((c: any) => ({ at: new Date(c.ts).toISOString(), agent: name(c.agent_id, c.client_name), agentId: c.agent_id, app: connectOption(connectedApp(c.agent_id, clientNames.get(c.agent_id) ?? c.client_name)), tool: c.tool, ok: c.ok })),
      check: {
        told: t ? { agent: name(t.agent_id, t.client_name), at: new Date(t.ts).toISOString() } : null,
        asked: pair ? { agent: name(pair.asked.agent_id, pair.asked.client_name), at: new Date(pair.asked.ts).toISOString() } : null,
        done: !!pair,
      },
    };
  });
}
