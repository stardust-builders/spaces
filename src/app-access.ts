import type { Db } from "./db.js";

// Used against agents aliased as "a" in the tenant scope. Access keys with the same label
// share an agent identity, so that identity is connected while any of those keys is valid.
export const agentHasAccess = `(
  case when a.agent_id = 'oauth' or a.agent_id like 'oauth:%'
    then a.oauth_disconnected_at is null or a.oauth_reconnected
    else exists (select 1 from api_tokens t where t.account_id = a.account_id
                  and t.client_label = a.agent_id and t.revoked_at is null and t.last_used_at is not null
                  and (t.expires_at is null or t.expires_at > now()))
  end
)`;

export async function oauthSpace(db: Db, accountId: string, agentId: string, issuedAt: number | undefined): Promise<string | null> {
  const args = [accountId, agentId, issuedAt ?? null];
  const [space] = await db.query<{ id: string; restore: boolean }>(
    `select s.id, (a.oauth_disconnected_at is not null and not a.oauth_reconnected) as restore
       from spaces s left join agents a on a.account_id=s.account_id and a.agent_id=$2
      where s.account_id=$1
        and (a.oauth_disconnected_at is null or $3::double precision >= extract(epoch from a.oauth_disconnected_at))
      order by s.created_at limit 1`, args);
  if (!space) return null;
  if (!space.restore) return space.id;
  const restored = await db.query(
    `update agents set oauth_reconnected=true where account_id=$1 and agent_id=$2
       and $3::double precision >= extract(epoch from oauth_disconnected_at) returning agent_id`, args);
  return restored.length ? space.id : null;
}

/** The caller supplies identities from the current account's app group, inside its tenant scope. */
export async function disconnectAgents(tx: Db, ids: string[]): Promise<void> {
  await (tx.control ?? tx).query(`update agents set oauth_disconnected_at=clock_timestamp(), oauth_reconnected=false
                  where agent_id=any($1) and agent_id like 'oauth:%'`, [ids]);
  await (tx.control ?? tx).query(`update api_tokens set revoked_at=now()
                  where client_label=any($1) and revoked_at is null`, [ids]);
}
