"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getPending, encodeSession, PENDING_COOKIE, SESSION_COOKIE, pendingCookieOptions, sessionCookieOptions } from "@/lib/session";
import { resolveAccount } from "@/lib/spaces";
import { mayTryActivation } from "@/lib/invites";
import type { InviteFormState } from "@/lib/invite-state";
import { db } from "@/lib/db";
import { clientIp } from "../../../src/ratelimit";
import { waitlistClient } from "../../../src/invites";
import { createWebSession } from "../../../src/web-sessions";

export async function activate(_state: InviteFormState | null, data: FormData): Promise<InviteFormState> {
  const input = String(data.get("code") ?? "").slice(0, 64);
  const pending = await getPending();
  if (!pending) return { input, feedback: { status: "expired_session" } };
  if (!await mayTryActivation(pending.sub, clientIp({ headers: await headers() }))) {
    return { input, feedback: { status: "rate_limited" } };
  }

  const [waiting] = await db().query<{ source: string; client_name: string | null }>("select source, client_name from waitlist where sub=$1", [pending.sub]);
  const source = waiting?.source.startsWith("mcp:") ? waiting.source : pending.source;
  const { sub, email, emailVerified, name, firstName } = pending;
  const result = await resolveAccount({ sub, email, emailVerified }, input.trim() || undefined, source);
  if (result.kind === "held") {
    const status = result.reason;
    return { input, feedback: status === "expired" ? { status, expiresAt: result.expiresAt ?? "" }
      : { status: status === "none" ? "invalid" : status } };
  }

  const activationApp = source.startsWith("mcp:") ? waitlistClient(source, waiting?.client_name ?? pending.clientName) ?? "your AI app" : undefined;
  const sid = await createWebSession(db(), result.accountId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, encodeSession({ sub, email, emailVerified, name, firstName, accountId: result.accountId, activationApp, wsid: pending.wsid, sid }), sessionCookieOptions);
  jar.set(PENDING_COOKIE, "", { ...pendingCookieOptions, maxAge: 0 });
  redirect(activationApp ? "/activate?joined=1" : "/start");
}
