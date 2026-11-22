import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_CLIENT_ID, WORKOS_FALLBACK_CLIENT_ID } from "@/lib/config";
import { encodePending, encodeSession, PENDING_COOKIE, SESSION_COOKIE, pendingCookieOptions, sessionCookieOptions } from "@/lib/session";
import { mayTryActivation } from "@/lib/invites";
import { clientIp } from "../../../../src/ratelimit";
import { normalizeCode } from "../../../../src/invites";
import { isAccountOnboarded, resolveAccount } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? req.nextUrl.origin;
  const fail = (why: string) => NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(why)}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  let pkce: { verifier: string; state: string; next: string; clientId?: string; invite?: string };
  try {
    pkce = JSON.parse(req.cookies.get("spaces_pkce")?.value ?? "");
  } catch {
    return fail("expired");
  }
  if (!state || !pkce || state !== pkce.state || typeof pkce.verifier !== "string"
    || (pkce.invite !== undefined && typeof pkce.invite !== "string")) return fail("state");
  const invite = normalizeCode(pkce.invite ?? "");
  const retry = (reason: string) => invite
    ? NextResponse.redirect(origin + "/join?" + new URLSearchParams({ code: invite, auth_error: "1" }))
    : fail(reason);
  if (!code) return retry("cancelled");
  const clientId = pkce.clientId && pkce.clientId === WORKOS_FALLBACK_CLIENT_ID ? pkce.clientId : WORKOS_CLIENT_ID;

  const r = await fetch("https://api.workos.com/user_management/authenticate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: clientId, grant_type: "authorization_code", code, code_verifier: pkce.verifier }),
  });
  if (!r.ok) {
    console.error("workos authenticate failed", r.status, await r.text().catch(() => ""));
    return retry("exchange");
  }
  const { user } = (await r.json()) as { user: { id: string; email?: string; email_verified?: boolean; first_name?: string | null; last_name?: string | null } };
  const identity = {
    sub: user.id,
    email: user.email?.toLowerCase() ?? null,
    emailVerified: user.email_verified !== false,
    name: [user.first_name, user.last_name].filter(Boolean).join(" ") || null,
  };
  const allowed = !pkce.invite || await mayTryActivation(identity.sub, clientIp(req));
  const result = await resolveAccount(identity, allowed ? pkce.invite : undefined);
  const go = (path: string) => {
    const res = NextResponse.redirect(origin + path);
    res.cookies.set("spaces_pkce", "", { path: "/auth", maxAge: 0 });
    return res;
  };

  if (result.kind === "held") {
    const reason = !allowed ? "rate_limited" : result.reason === "revoked" ? "invalid" : result.reason;
    const res = go("/activate?reason=" + reason);
    res.cookies.set(PENDING_COOKIE, encodePending({
      ...identity, source: result.source, clientName: result.clientName, expiresAt: result.expiresAt,
    }), pendingCookieOptions);
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
    return res;
  }

  // No explicit destination: people with a set-up space go to it, everyone else to setup.
  const { accountId } = result;
  const next = typeof pkce.next === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(pkce.next) ? pkce.next
    : (await isAccountOnboarded(accountId).catch(() => true)) ? "/space" : "/start";
  const res = go(next);
  res.cookies.set(SESSION_COOKIE, encodeSession({ ...identity, accountId }), sessionCookieOptions);
  res.cookies.set(PENDING_COOKIE, "", { ...pendingCookieOptions, maxAge: 0 });
  return res;
}
