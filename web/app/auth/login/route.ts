import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_API_URL, WORKOS_CLIENT_ID, WORKOS_FALLBACK_CLIENT_ID } from "@/lib/config";
import { authOrigin } from "@/lib/auth-origin";
import { getSession } from "@/lib/session";
import { normalizeCode } from "../../../../src/invites";
import { isAccountOnboarded } from "@/lib/spaces";

export const dynamic = "force-dynamic";

// AuthKit sign-in as a public client (authorization code + PKCE): no WorkOS API key needed.
export async function GET(req: NextRequest) {
  const origin = authOrigin(req);
  const verifier = randomBytes(32).toString("base64url");
  const invite = normalizeCode(req.nextUrl.searchParams.get("invite") ?? "");
  // The invite rides along in state too, so a sign-in that outlives the cookie can still send people back to it.
  const state = randomBytes(16).toString("base64url") + (invite ? "." + invite : "");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const nextParam = req.nextUrl.searchParams.get("next");
  const next = nextParam && /^\/(?!\/)[\w\-/?=&.%]*$/.test(nextParam) ? nextParam : "";
  // Already signed in: skip the identity provider.
  const session = await getSession().catch(() => null);
  if (session && req.nextUrl.searchParams.get("via") !== "fallback") {
    const to = next || ((await isAccountOnboarded(session.accountId).catch(() => true)) ? "/space" : "/start");
    return NextResponse.redirect(`${origin}${to}`);
  }
  const clientId = req.nextUrl.searchParams.get("via") === "fallback" && WORKOS_FALLBACK_CLIENT_ID ? WORKOS_FALLBACK_CLIENT_ID : WORKOS_CLIENT_ID;
  if (!clientId) return new NextResponse("Sign-in requires WORKOS_CLIENT_ID.", { status: 503 });
  const viaGoogle = req.nextUrl.searchParams.get("method") === "google";
  const url = new URL(`${WORKOS_API_URL}/user_management/authorize`);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/auth/callback`,
    response_type: "code",
    provider: viaGoogle ? "GoogleOAuth" : "authkit",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(!viaGoogle && req.nextUrl.searchParams.get("signup") ? { screen_hint: "sign-up" } : {}),
    // Signing out of Spaces doesn't end the AuthKit session, so without this AuthKit silently
    // signs the last person back in. Always ask who is signing in.
    ...(!viaGoogle ? { max_age: "0" } : {}),
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("spaces_pkce", JSON.stringify({ verifier, state, clientId, next, ...(invite ? { invite } : {}) }), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/auth", maxAge: 1800,
  });
  return res;
}
