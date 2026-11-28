import { NextResponse, type NextRequest } from "next/server";
import { PENDING_COOKIE, SESSION_COOKIE, decodePending, decodeSession, pendingCookieOptions, sessionCookieOptions } from "@/lib/session";
import { WORKOS_API_URL } from "@/lib/config";
import { db } from "@/lib/db";
import { revokeWebSession } from "../../../../src/web-sessions";

export const dynamic = "force-dynamic";

/** End the AuthKit session too. Otherwise "Continue with email" silently signs the last person back in. */
async function endAuthKitSession(req: NextRequest) {
  const wsid = decodeSession(req.cookies.get(SESSION_COOKIE)?.value)?.wsid ?? decodePending(req.cookies.get(PENDING_COOKIE)?.value)?.wsid;
  if (!wsid) return;
  try {
    const r = await fetch(`${WORKOS_API_URL}/user_management/sessions/logout?session_id=${encodeURIComponent(wsid)}`,
      { redirect: "manual", signal: AbortSignal.timeout(4000) });
    if (r.status >= 400) console.error("workos logout failed", r.status, (await r.text().catch(() => "")).slice(0, 200));
  } catch (e) {
    console.error("workos logout failed", (e as Error).message);
  }
}

async function signOut(req: NextRequest, next: string | null) {
  // Revoke our server-side session first, so a copy of the cookie stops working even if the rest fails.
  await revokeWebSession(db(), decodeSession(req.cookies.get(SESSION_COOKIE)?.value)?.sid)
    .catch((e) => console.error("session revoke failed", (e as Error)?.name));
  await endAuthKitSession(req);
  // Only back to the invite pages (keeping a code), never an arbitrary URL.
  const to = next === "/activate" || (next && /^\/join(\?code=[\w-]{1,64})?$/.test(next)) ? next : "/";
  // 303 so a POST is followed by a GET page load (fresh render, no client router cache).
  const res = NextResponse.redirect(new URL(to, req.url), 303);
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
  res.cookies.set(PENDING_COOKIE, "", { ...pendingCookieOptions, maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  return signOut(req, (form?.get("next") as string | null) ?? req.nextUrl.searchParams.get("next"));
}

// Kept for old links. Never sign out on a router prefetch or client-side (RSC) fetch:
// <Link> prefetches would end the session just by rendering the link.
export async function GET(req: NextRequest) {
  if (req.headers.get("next-router-prefetch") || req.headers.get("purpose") === "prefetch"
    || req.headers.get("sec-purpose")?.includes("prefetch") || req.headers.get("rsc")) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  return signOut(req, req.nextUrl.searchParams.get("next"));
}
