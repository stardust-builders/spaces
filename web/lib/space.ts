import "server-only";
import { redirect } from "next/navigation";
import { controlScope, scoped } from "../../src/scope";
import { reconcileSpaceName, resolvedSpaceName } from "../../src/name-prompt";
import type { Db } from "../../src/db";
import type { Principal } from "../../src/core";
import { agentLabel } from "../../src/agents";
import { db } from "./db";
import { getSession, type Session } from "./session";

/** `storage` names the member's own Postgres provider when Zero Data Retention is on, else null (Spaces Hosted). */
export interface Ctx { session: Session; p: Principal; spaceName: string; storage: string | null }

export async function webPrincipal(accountId: string): Promise<Principal | null> {
  const [space] = await db().query("select id from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  return space ? { accountId, spaceId: space.id, actorAccountId: accountId, agentClientId: "web" } : null;
}

/** Session -> principal for web edits (agent "web"). Redirects to sign-in when signed out. */
export async function requireCtx(next = "/space", opts?: { persistName?: boolean }): Promise<Ctx> {
  const session = await getSession();
  if (!session) redirect(`/auth/login?next=${encodeURIComponent(next)}`);
  const p = await webPrincipal(session.accountId);
  if (!p) redirect("/auth/logout");
  const { spaceName, storage } = await controlScope(db(), p, async (tx) => {
    const [account] = await tx.query<{ email: string | null; display_name: string | null }>(
      "select email, display_name from accounts where id=$1", [p.accountId]);
    const [own] = await tx.query<{ provider: string }>("select provider from space_storage where space_id=$1", [p.spaceId]);
    const storage = own?.provider ?? null;
    if (opts?.persistName) return { spaceName: await reconcileSpaceName(tx, p, account), storage };
    const [space] = await tx.query<{ name: string }>("select name from spaces where id=$1", [p.spaceId]);
    return { spaceName: resolvedSpaceName(space?.name ?? "", account), storage };
  });
  return { session, p, spaceName, storage };
}

/** Run with Postgres row-level security confined to the signed-in user's space. */
export const inSpace = <T>(c: Ctx, fn: (tx: Db) => Promise<T>) => scoped(db(), c.p, fn);
export const inControl = <T>(c: Ctx, fn: (tx: Db) => Promise<T>) => controlScope(db(), c.p, fn);

export type AgentMap = Map<string, string>;
export async function agentNames(tx: Db): Promise<AgentMap> {
  const rows = await (tx.control ?? tx).query("select agent_id, client_name, display_name from agents");
  return new Map(rows.map((r: any) => [r.agent_id, agentLabel(r.agent_id, r.client_name, r.display_name)]));
}
export const nameOf = (m: AgentMap, id: string | null) => (id && m.get(id)) || agentLabel(id);

export function ago(d: string | Date): string {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toISOString().slice(0, 10);
}
