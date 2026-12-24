import "server-only";
import type { Db } from "../../src/db";
import { PRODUCTION_MCP_BASE_URLS } from "../../src/public-urls";
import { controlScope } from "../../src/scope";
import { WORKOS_API_URL, WORKOS_FALLBACK_CLIENT_ID } from "./config";

interface AuthorizedApplication {
  oauth_resource?: string | null;
  application: { client_id: string; id: string; redirect_uris?: { uri: string }[] };
}

const spacesResources = new Set(PRODUCTION_MCP_BASE_URLS.map((origin) => `${origin}/mcp`));

function isChatGPTGrant({ oauth_resource, application }: AuthorizedApplication): boolean {
  if (!oauth_resource || !spacesResources.has(oauth_resource) || !application.client_id) return false;
  return application.redirect_uris?.some(({ uri }) => {
    if (!URL.canParse(uri)) return false;
    const url = new URL(uri);
    return url.origin === "https://chatgpt.com" && !url.username && !url.password && !url.search && !url.hash && (
      url.pathname === "/connector_platform_oauth_redirect" || /^\/connector\/oauth\/[\w-]+$/.test(url.pathname)
    );
  }) ?? false;
}

/** Muse signs in with its client metadata document on platform.muse.ai (seen in production, 2026-12-13). */
function isMuseGrant({ oauth_resource, application }: AuthorizedApplication): boolean {
  if (!oauth_resource || !spacesResources.has(oauth_resource) || !URL.canParse(application.client_id)) return false;
  const url = new URL(application.client_id);
  return url.protocol === "https:" && url.hostname === "platform.muse.ai" && !url.username && !url.password;
}

/** Apps whose sign-in we look up directly, because they finish signing in well before their first request. */
const GRANT_APPS = [
  { app: "chatgpt", clientName: "openai-mcp", matches: isChatGPTGrant },
  { app: "muse", clientName: "Muse", matches: isMuseGrant },
] as const;

function workosKeys(): string[] {
  return [...new Set([process.env.WORKOS_API_KEY?.trim(), process.env.WORKOS_FALLBACK_API_KEY?.trim()]
    .filter((key): key is string => Boolean(key)))];
}

export function canRevokeOAuth(): boolean {
  const needsFallback = WORKOS_FALLBACK_CLIENT_ID || process.env.AUTHKIT_FALLBACK_DOMAINS?.trim();
  return Boolean(process.env.WORKOS_API_KEY?.trim() && (!needsFallback || workosKeys().length === 2));
}

export async function workosUsers(db: Db, accountId: string): Promise<string[]> {
  const rows = await db.query<{ sub: string }>(
    `select external_id as sub from accounts where id=$1 and external_id is not null
     union select sub from account_identities where account_id=$1`, [accountId]);
  return rows.map(({ sub }) => sub);
}

/** Discover authorization before ChatGPT or Muse makes its first MCP request. The regular agent record
 *  lets onboarding completion, Apps, and disconnect use the same connection. */
export async function recognizeAppAuthorizations(db: Db, accountId: string): Promise<void> {
  if (!workosKeys().length) return;
  const [space] = await db.query<{ id: string; checked_after: string }>(
    "select id, clock_timestamp()::text as checked_after from spaces where account_id=$1 order by created_at limit 1", [accountId]);
  if (!space) return;
  const users = await workosUsers(db, accountId);
  const signal = AbortSignal.timeout(3500);
  const results = await Promise.allSettled(users.map((sub) => listAuthorizedApplications(sub, signal)));
  const grants = results.flatMap((result) => result.status === "fulfilled" ? result.value.grants : []);

  for (const { clientName, matches } of GRANT_APPS) {
    const clientIds = [...new Set(grants.filter(matches).map(({ application }) => `oauth:${application.client_id}`))];
    if (!clientIds.length) continue;
    await controlScope(db, { accountId, spaceId: space.id }, (tx) => tx.query(
      `insert into agents (account_id, agent_id, client_name)
         select $1, unnest($2::text[]), $4
       on conflict (account_id, agent_id) do update set
         client_name = excluded.client_name,
         oauth_reconnected = agents.oauth_disconnected_at is not null
       where (agents.oauth_disconnected_at is null or agents.oauth_disconnected_at < $3::timestamptz)
         and (agents.client_name is distinct from excluded.client_name
           or (agents.oauth_disconnected_at is not null and not agents.oauth_reconnected))`,
      [accountId, clientIds, space.checked_after, clientName]));
  }
}

/** @deprecated name kept for existing callers and tests. */
export const recognizeChatGPTAuthorization = recognizeAppAuthorizations;

/** On account deletion: revoke every grant to Spaces, so a new account with the same login
 *  doesn't inherit an app (for example ChatGPT) that was authorized for the deleted one. */
export async function revokeAllSpacesGrants(users: string[]): Promise<void> {
  if (!users.length || !workosKeys().length) return;
  const signal = AbortSignal.timeout(8000);
  const lists = await Promise.allSettled(users.map((sub) => listAuthorizedApplications(sub, signal)));
  await Promise.allSettled(lists.flatMap((list) => list.status === "fulfilled"
    ? list.value.grants.filter(({ oauth_resource }) => oauth_resource && spacesResources.has(oauth_resource))
      .map(({ application }) => fetch(`${list.value.endpoint}/${encodeURIComponent(application.id)}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${list.value.key}` }, signal }))
    : []));
}

export async function revokeOAuthAccess(users: string[], clientIds: string[]): Promise<void> {
  if (!clientIds.length) return;
  if (!canRevokeOAuth()) throw new Error("WorkOS revocation is unavailable");
  if (!users.length) throw new Error("No WorkOS user for this account");

  const signal = AbortSignal.timeout(8000);
  const requests = await Promise.all(users.map(async (sub) => {
    const { endpoint, key, grants } = await listAuthorizedApplications(sub, signal);
    const ids = new Set(grants.filter(({ application }) => clientIds.includes(application.client_id)).map(({ application }) => application.id));
    return [...ids].map((id) => ({ key, url: `${endpoint}/${encodeURIComponent(id)}` }));
  }));
  const results = await Promise.allSettled(requests.flat().map(async ({ url, key }) => {
    const response = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${key}` }, signal });
    if (!response.ok && response.status !== 404) throw new Error(`WorkOS revocation returned ${response.status}`);
  }));
  if (results.some((result) => result.status === "rejected")) throw new Error("WorkOS revocation did not finish");
}

async function listAuthorizedApplications(sub: string, signal: AbortSignal) {
  const endpoint = `${WORKOS_API_URL}/user_management/users/${encodeURIComponent(sub)}/authorized_applications`;
  // Resolve each user against their environment before revoking client IDs. An unknown
  // identity must not look like a successful disconnect when keys are misconfigured.
  for (const key of workosKeys()) {
    const headers = { Authorization: `Bearer ${key}` };
    const url = new URL(endpoint);
    url.searchParams.set("limit", "100");
    let response = await fetch(url, { headers, signal, cache: "no-store" });
    if (response.status === 404) continue;

    const grants: AuthorizedApplication[] = [];
    for (;;) {
      if (!response.ok) throw new Error(`WorkOS authorization list returned ${response.status}`);
      const page = await response.json() as {
        data: AuthorizedApplication[];
        list_metadata: { after: string | null };
      };
      grants.push(...page.data);
      if (!page.list_metadata.after) break;
      url.searchParams.set("after", page.list_metadata.after);
      response = await fetch(url, { headers, signal, cache: "no-store" });
    }
    return { endpoint, key, grants };
  }
  throw new Error("WorkOS user not found in either environment");
}
