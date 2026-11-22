import type { Db } from "./db.js";
import { connectedApp, type ConnectApp } from "./connect-apps.js";
import { scoped } from "./scope.js";

const CONNECTION_CALLS = ["initialize", "get_context", "search", "read", "remember", "write", "http:context"];

export async function hasConnectedApp(db: Db, accountId: string, app: ConnectApp, since: string): Promise<boolean> {
  const [space] = await db.query<{ id: string }>("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!space) return false;

  const calls = await scoped(db, { accountId, spaceId: space.id }, (tx) => tx.query<{ agent_id: string; client_name: string | null }>(
    `select distinct calls.agent_id, coalesce(agents.client_name, calls.client_name) as client_name
       from calls
       left join agents on agents.account_id = calls.account_id and agents.agent_id = calls.agent_id
      where calls.account_id = $1 and calls.ts >= greatest($2::timestamptz, now() - interval '90 days')
        and calls.ok and calls.tool = any($3) and calls.agent_id is not null
        and calls.agent_id !~ '^(web|system|spaces$)'`, [accountId, since, CONNECTION_CALLS]));
  return calls.some((call) => connectedApp(call.agent_id, call.client_name) === app);
}
