import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_CLIENT_ID, WORKOS_FALLBACK_CLIENT_ID } from "@/lib/config";
import { getSession } from "@/lib/session";
import { normalizeCode } from "../../../../src/invites";
import { isAccountOnboarded } from "@/lib/spaces";

export const dynamic = "force-dynamic";

// AuthKit sign-in as a public client (authorization code + PKCE): no WorkOS API key needed.
export async function GET(req: NextRequest) {
  const origin = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? req.nextUrl.origin;
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const nextParam = req.nextUrl.searchParams.get("next");
  const next = nextParam && /^\/(?!\/)[\w\-/?=&.%]*$/.test(nextParam) ? nextParam : "";
  const invite = normalizeCode(req.nextUrl.searchParams.get("invite") ?? "");
  // Already signed in: skip the identity provider.
  const session = await getSession().catch(() => null);
  if (session && req.nextUrl.searchParams.get("via") !== "fallback") {
    const to = next || ((await isAccountOnboarded(session.accountId).catch(() => true)) ? "/space" : "/start");
    return NextResponse.redirect(`${origin}${to}`);
  }
  const clientId = req.nextUrl.searchParams.get("via") === "fallback" && WORKOS_FALLBACK_CLIENT_ID ? WORKOS_FALLBACK_CLIENT_ID : WORKOS_CLIENT_ID;
  const viaGoogle = req.nextUrl.searchParams.get("method") === "google";
  const url = new URL("https://api.workos.com/user_management/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/auth/callback`,
    response_type: "code",
    provider: viaGoogle ? "GoogleOAuth" : "authkit",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(!viaGoogle && req.nextUrl.searchParams.get("signup") ? { screen_hint: "sign-up" } : {}),
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("spaces_pkce", JSON.stringify({ verifier, state, clientId, next, ...(invite ? { invite } : {}) }), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/auth", maxAge: 600,
  });
  return res;
}
