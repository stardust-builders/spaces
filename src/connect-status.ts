import { agentHasAccess } from "./app-access.js";
import type { Db } from "./db.js";
import { connectedApp, connectOption, type ConnectApp } from "./connect-apps.js";
import { controlScope } from "./scope.js";

const CONNECTION_CALLS = ["initialize", "tools/list", "get_context", "search", "read", "remember", "write", "http:context"];

export async function hasConnectedApp(db: Db, accountId: string, app: ConnectApp, since: string): Promise<boolean> {
  const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!space) return false;

  const calls = await controlScope(db, { accountId, spaceId: space.id }, (tx) => tx.query<{ agent_id: string; client_name: string | null }>(
    `select distinct calls.agent_id, coalesce(a.client_name, calls.client_name) as client_name
       from calls
       left join agents a on a.account_id = calls.account_id and a.agent_id = calls.agent_id
      where calls.account_id = $1 and calls.ts >= greatest($2::timestamptz, now() - interval '90 days')
        and calls.ok and calls.tool = any($3) and calls.agent_id is not null
        and (a.agent_id is null or ${agentHasAccess})
        and (a.oauth_disconnected_at is null or calls.ts > a.oauth_disconnected_at)
        and calls.agent_id !~ '^(web|system|spaces$)'`, [accountId, since, CONNECTION_CALLS]));
  return calls.some((call) => connectOption(connectedApp(call.agent_id, call.client_name)) === connectOption(app));
}

/** Every registry app that still has access to this account's space, for the coverage indicator. */
export async function connectedApps(db: Db, accountId: string): Promise<ConnectApp[]> {
  const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!space) return [];
  const agents = await controlScope(db, { accountId, spaceId: space.id }, (tx) => tx.query<{ agent_id: string; client_name: string | null }>(
    `select agent_id, client_name from agents a
      where account_id = $1 and ${agentHasAccess} and agent_id !~ '^(web|system|spaces$)'`, [accountId]));
  return [...new Set(agents.map((a) => connectOption(connectedApp(a.agent_id, a.client_name))))];
}
