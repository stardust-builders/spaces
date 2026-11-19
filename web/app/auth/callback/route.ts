import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_CLIENT_ID, WORKOS_FALLBACK_CLIENT_ID } from "@/lib/config";
import { encodeSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { isAccountOnboarded, resolveAccount } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? req.nextUrl.origin;
  const fail = (why: string) => NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(why)}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  let pkce: { verifier: string; state: string; next: string; clientId?: string };
  try {
    pkce = JSON.parse(req.cookies.get("spaces_pkce")?.value ?? "");
  } catch {
    return fail("expired");
  }
  if (!code || !state || state !== pkce.state) return fail("state");
  const clientId = pkce.clientId && pkce.clientId === WORKOS_FALLBACK_CLIENT_ID ? pkce.clientId : WORKOS_CLIENT_ID;

  const r = await fetch("https://api.workos.com/user_management/authenticate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: clientId, grant_type: "authorization_code", code, code_verifier: pkce.verifier }),
  });
  if (!r.ok) {
    console.error("workos authenticate failed", r.status, await r.text().catch(() => ""));
    return fail("exchange");
  }
  const { user } = (await r.json()) as { user: { id: string; email?: string; email_verified?: boolean; first_name?: string | null; last_name?: string | null } };
  const email = user.email?.toLowerCase() ?? null;
  const accountId = await resolveAccount(user.id, email, user.email_verified !== false);
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || null;

  // No explicit destination: people with a set-up space go to it, everyone else to setup.
  const next = pkce.next || ((await isAccountOnboarded(accountId).catch(() => true)) ? "/space" : "/start");
  const res = NextResponse.redirect(`${origin}${next}`);
  res.cookies.set(SESSION_COOKIE, encodeSession({ sub: user.id, accountId, email, name }), sessionCookieOptions);
  res.cookies.set("spaces_pkce", "", { path: "/auth", maxAge: 0 });
  return res;
}
