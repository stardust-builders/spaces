import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_CLIENT_ID } from "@/lib/config";
import { encodeSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { resolveAccount } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? req.nextUrl.origin;
  const fail = (why: string) => NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(why)}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  let pkce: { verifier: string; state: string; next: string };
  try {
    pkce = JSON.parse(req.cookies.get("spaces_pkce")?.value ?? "");
  } catch {
    return fail("expired");
  }
  if (!code || !state || state !== pkce.state) return fail("state");

  const r = await fetch("https://api.workos.com/user_management/authenticate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: WORKOS_CLIENT_ID, grant_type: "authorization_code", code, code_verifier: pkce.verifier }),
  });
  if (!r.ok) {
    console.error("workos authenticate failed", r.status, await r.text().catch(() => ""));
    return fail("exchange");
  }
  const { user } = (await r.json()) as { user: { id: string; email?: string; first_name?: string | null; last_name?: string | null } };
  const email = user.email?.toLowerCase() ?? null;
  const accountId = await resolveAccount(user.id, email);
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || null;

  const res = NextResponse.redirect(`${origin}${pkce.next}`);
  res.cookies.set(SESSION_COOKIE, encodeSession({ sub: user.id, accountId, email, name }), sessionCookieOptions);
  res.cookies.set("spaces_pkce", "", { path: "/auth", maxAge: 0 });
  return res;
}
