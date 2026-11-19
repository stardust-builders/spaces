import type { Db } from "./db.js";
import { createAccount } from "./core.js";

export interface Identity { sub: string; email: string | null; emailVerified?: boolean; issuer?: string | null }

/**
 * Map a login (OAuth subject) to an account. Shared by the MCP server and the web app.
 * 1. Known subject: accounts.external_id or account_identities.
 * 2. Verified email: claim an unclaimed account (external_id null), else link this subject to the
 *    oldest account with that email (keeps a user's space when the identity provider issues new ids,
 *    e.g. moving WorkOS staging -> production).
 * 3. Otherwise create a fresh account + space.
 */
export async function resolveAccount(db: Db, id: Identity): Promise<string> {
  const known = async () => (await db.query(
    "select id from accounts where external_id=$1 union all select account_id from account_identities where sub=$1 limit 1", [id.sub]))[0]?.id as string | undefined;
  const k = await known();
  if (k) return k;
  const email = id.email?.toLowerCase() ?? null;
  if (email && id.emailVerified !== false) {
    const [claimed] = await db.query(
      "update accounts set external_id=$1 where id=(select id from accounts where lower(email)=$2 and external_id is null order by created_at limit 1) returning id",
      [id.sub, email]);
    if (claimed) return claimed.id;
    const [linked] = await db.query(
      `insert into account_identities (sub, account_id, issuer, email)
         select $1, id, $3, $2 from accounts where lower(email)=$2 order by created_at limit 1
       on conflict (sub) do update set sub=excluded.sub returning account_id`,
      [id.sub, email, id.issuer ?? null]);
    if (linked) return linked.account_id;
  }
  try {
    return (await createAccount(db, { email: email ?? undefined, externalId: id.sub })).accountId;
  } catch (e: any) {
    if (e?.code !== "23505") throw e; // concurrent first login: re-read
    return (await known())!;
  }
}
