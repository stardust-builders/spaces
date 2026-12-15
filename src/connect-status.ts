import { agentHasAccess } from "./app-access.js";
import type { Db } from "./db.js";
import { connectedApp, connectOption, type ConnectApp } from "./connect-apps.js";
import { scoped } from "./scope.js";

const MEMORY_CALLS = ["get_context", "search", "read", "remember", "write", "http:context"];
const CONNECTION_CALLS = ["initialize", "tools/list", ...MEMORY_CALLS];

export async function hasConnectedApp(db: Db, accountId: string, app: ConnectApp, since: string): Promise<boolean> {
  const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!space) return false;

  const calls = await scoped(db, { accountId, spaceId: space.id }, (tx) => tx.query<{ agent_id: string; client_name: string | null }>(
    `select distinct calls.agent_id, coalesce(a.client_name, calls.client_name) as client_name
       from calls
       left join agents a on a.account_id = calls.account_id and a.agent_id = calls.agent_id
      where calls.account_id = $1 and calls.ts >= greatest($2::timestamptz, now() - interval '90 days')
        and calls.ok and calls.tool = any($3) and calls.agent_id is not null
        and (a.agent_id is null or ${agentHasAccess})
        and (a.oauth_disconnected_at is null or calls.ts > a.oauth_disconnected_at)
        and calls.agent_id !~ '^(web|system|spaces$)'`, [accountId, since, app === "chatgpt" ? MEMORY_CALLS : CONNECTION_CALLS]));
  return calls.some((call) => connectOption(connectedApp(call.agent_id, call.client_name)) === connectOption(app));
}

/** Every registry app that still has access to this account's space, for the coverage indicator. */
export async function connectedApps(db: Db, accountId: string, { forSetup = false } = {}): Promise<ConnectApp[]> {
  const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!space) return [];
  const agents = await scoped(db, { accountId, spaceId: space.id }, (tx) => tx.query<{
    agent_id: string; client_name: string | null; used_spaces: boolean;
  }>(
    `select agent_id, client_name, (not $2::boolean or exists (
       select 1 from calls c where c.account_id = a.account_id and c.agent_id = a.agent_id
         and c.ok and c.tool = any($3) and (a.oauth_disconnected_at is null or c.ts > a.oauth_disconnected_at)
     )) as used_spaces from agents a
      where account_id = $1 and ${agentHasAccess} and agent_id !~ '^(web|system|spaces$)'`, [accountId, forSetup, MEMORY_CALLS]));
  const apps = new Set<ConnectApp>();
  for (const agent of agents) {
    const app = connectOption(connectedApp(agent.agent_id, agent.client_name));
    // ChatGPT can finish OAuth or discover tools before it uses Spaces in a chat.
    if (app !== "chatgpt" || agent.used_spaces) apps.add(app);
  }
  return [...apps];
}
