import "server-only";
import type { Db } from "../../src/db";
import { WORKOS_API_URL, WORKOS_FALLBACK_CLIENT_ID } from "./config";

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

export async function revokeOAuthAccess(users: string[], clientIds: string[]): Promise<void> {
  if (!clientIds.length) return;
  if (!canRevokeOAuth()) throw new Error("WorkOS revocation is unavailable");
  if (!users.length) throw new Error("No WorkOS user for this account");

  const signal = AbortSignal.timeout(8000);
  const requests = await Promise.all(users.map((sub) => authorizedApplications(sub, clientIds, signal)));
  const results = await Promise.allSettled(requests.flat().map(async ({ url, key }) => {
    const response = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${key}` }, signal });
    if (!response.ok && response.status !== 404) throw new Error(`WorkOS revocation returned ${response.status}`);
  }));
  if (results.some((result) => result.status === "rejected")) throw new Error("WorkOS revocation did not finish");
}

async function authorizedApplications(sub: string, clientIds: string[], signal: AbortSignal) {
  const endpoint = `${WORKOS_API_URL}/user_management/users/${encodeURIComponent(sub)}/authorized_applications`;
  // Resolve each user against their environment before revoking client IDs. An unknown
  // identity must not look like a successful disconnect when keys are misconfigured.
  for (const key of workosKeys()) {
    const headers = { Authorization: `Bearer ${key}` };
    const url = new URL(endpoint);
    url.searchParams.set("limit", "100");
    let response = await fetch(url, { headers, signal, cache: "no-store" });
    if (response.status === 404) continue;

    const applications = new Set<string>();
    for (;;) {
      if (!response.ok) throw new Error(`WorkOS authorization list returned ${response.status}`);
      const page = await response.json() as {
        data: { application: { client_id: string; id: string } }[];
        list_metadata: { after: string | null };
      };
      for (const { application } of page.data) {
        if (clientIds.includes(application.client_id)) applications.add(application.id);
      }
      if (!page.list_metadata.after) break;
      url.searchParams.set("after", page.list_metadata.after);
      response = await fetch(url, { headers, signal, cache: "no-store" });
    }
    return [...applications].map((id) => ({ key, url: `${endpoint}/${encodeURIComponent(id)}` }));
  }
  throw new Error("WorkOS user not found in either environment");
}
