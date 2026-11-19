import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { WORKOS_CLIENT_ID, WORKOS_FALLBACK_CLIENT_ID } from "@/lib/config";

export const dynamic = "force-dynamic";

// AuthKit sign-in as a public client (authorization code + PKCE): no WorkOS API key needed.
export async function GET(req: NextRequest) {
  const origin = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? req.nextUrl.origin;
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const next = req.nextUrl.searchParams.get("next");
  const clientId = req.nextUrl.searchParams.get("via") === "fallback" && WORKOS_FALLBACK_CLIENT_ID ? WORKOS_FALLBACK_CLIENT_ID : WORKOS_CLIENT_ID;
  const url = new URL("https://api.workos.com/user_management/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/auth/callback`,
    response_type: "code",
    provider: "authkit",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(req.nextUrl.searchParams.get("signup") ? { screen_hint: "sign-up" } : {}),
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("spaces_pkce", JSON.stringify({ verifier, state, clientId, next: next && /^\/(?!\/)[\w\-/?=&.%]*$/.test(next) ? next : "/start" }), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/auth", maxAge: 600,
  });
  return res;
}
