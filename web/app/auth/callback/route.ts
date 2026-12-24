import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_API_URL, WORKOS_CLIENT_ID, WORKOS_FALLBACK_CLIENT_ID } from "@/lib/config";
import { authOrigin } from "@/lib/auth-origin";
import { encodePending, encodeSession, PENDING_COOKIE, SESSION_COOKIE, pendingCookieOptions, sessionCookieOptions } from "@/lib/session";
import { mayTryActivation } from "@/lib/invites";
import { clientIp } from "../../../../src/ratelimit";
import { normalizeCode } from "../../../../src/invites";
import { isAccountOnboarded, resolveAccount } from "@/lib/spaces";
import { db } from "@/lib/db";
import { STORAGE_INTENT } from "@/lib/storage-intent";
import { createWebSession } from "../../../../src/web-sessions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = authOrigin(req);
  const fail = (why: string) => NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(why)}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  let pkce: { verifier: string; state: string; next: string; clientId?: string; invite?: string } | null = null;
  try {
    pkce = JSON.parse(req.cookies.get("spaces_pkce")?.value ?? "");
  } catch { /* handled below */ }
  // An invite also travels in state, so an expired or mismatched sign-in still returns to that invite.
  const invite = normalizeCode((pkce && typeof pkce.invite === "string" ? pkce.invite : null) ?? state?.split(".")[1] ?? "");
  const retry = (reason: string) => invite
    ? NextResponse.redirect(origin + "/join?" + new URLSearchParams({ code: invite, auth_error: "1" }))
    : fail(reason);
  if (!pkce || typeof pkce !== "object") return retry("expired");
  if (!state || state !== pkce.state || typeof pkce.verifier !== "string"
    || (pkce.invite !== undefined && typeof pkce.invite !== "string")) return retry("state");
  if (!code) return retry("cancelled");
  const clientId = pkce.clientId && pkce.clientId === WORKOS_FALLBACK_CLIENT_ID ? pkce.clientId : WORKOS_CLIENT_ID;

  if (!clientId) return retry("configuration");

  const r = await fetch(`${WORKOS_API_URL}/user_management/authenticate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: clientId, grant_type: "authorization_code", code, code_verifier: pkce.verifier }),
  });
  if (!r.ok) {
    console.error("workos authenticate failed", r.status, await r.text().catch(() => ""));
    return retry("exchange");
  }
  const { user, access_token } = (await r.json()) as { access_token?: string; user: { id: string; email?: string; email_verified?: boolean; first_name?: string | null; last_name?: string | null } };
  // The AuthKit session id (sid claim). The token came straight from WorkOS over TLS, so it is read, not verified.
  let wsid: string | undefined;
  try {
    const sid = JSON.parse(Buffer.from(access_token?.split(".")[1] ?? "", "base64url").toString()).sid;
    if (typeof sid === "string" && /^[\w-]{1,100}$/.test(sid)) wsid = sid;
  } catch { /* no session id: sign-out just won't end the AuthKit session */ }
  const identity = {
    sub: user.id,
    email: user.email?.toLowerCase() ?? null,
    emailVerified: user.email_verified === true,
    firstName: user.first_name ?? null,
    name: [user.first_name, user.last_name].filter(Boolean).join(" ") || null,
  };
  const allowed = !invite || await mayTryActivation(identity.sub, clientIp(req));
  const result = await resolveAccount(identity, allowed && invite ? invite : undefined);
  const go = (path: string) => {
    const res = NextResponse.redirect(origin + path);
    res.cookies.set("spaces_pkce", "", { path: "/auth", maxAge: 0 });
    return res;
  };

  if (result.kind === "held") {
    const reason = !allowed ? "rate_limited" : result.reason === "revoked" ? "invalid" : result.reason;
    const res = go("/activate?reason=" + reason);
    res.cookies.set(PENDING_COOKIE, encodePending({
      ...identity, source: result.source, clientName: result.clientName, expiresAt: result.expiresAt, wsid,
    }), pendingCookieOptions);
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
    return res;
  }

  // People with a set-up space go to it (even from an invite link, which asks for setup); everyone else to setup.
  const { accountId } = result;
  const asked = typeof pkce.next === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(pkce.next) ? pkce.next : "";
  const onboarded = !asked || asked.startsWith("/start") ? await isAccountOnboarded(accountId).catch(() => true) : false;
  // Members who chose "Start with your own database" have a space already: send them to switch it in Settings.
  const ownDatabase = req.cookies.get(STORAGE_INTENT)?.value === "byo";
  const next = asked && !(onboarded && asked.startsWith("/start")) ? asked
    : onboarded ? (ownDatabase ? "/settings/storage" : "/space") : "/start";
  const sid = await createWebSession(db(), accountId);
  const res = go(next);
  if (ownDatabase && onboarded) res.cookies.set(STORAGE_INTENT, "", { path: "/", maxAge: 0 });
  res.cookies.set(SESSION_COOKIE, encodeSession({ ...identity, accountId, wsid, sid }), sessionCookieOptions);
  res.cookies.set(PENDING_COOKIE, "", { ...pendingCookieOptions, maxAge: 0 });
  return res;
}
