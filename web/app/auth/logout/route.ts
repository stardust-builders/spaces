import { NextResponse, type NextRequest } from "next/server";
import { PENDING_COOKIE, SESSION_COOKIE, decodePending, decodeSession, pendingCookieOptions, sessionCookieOptions } from "@/lib/session";
import { WORKOS_API_URL } from "@/lib/config";
import { db } from "@/lib/db";
import { authOrigin } from "@/lib/auth-origin";
import { confirmHref, logoutTarget, sameOrigin } from "@/lib/logout";
import { revokeWebSession, webSessionActive } from "../../../../src/web-sessions";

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
  return clearCookies(req, logoutTarget(next));
}

function clearCookies(req: NextRequest, to: string, { pending = true } = {}) {
  // 303 so a POST is followed by a GET page load (fresh render, no client router cache).
  const res = NextResponse.redirect(new URL(to, req.url), 303);
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
  if (pending) res.cookies.set(PENDING_COOKIE, "", { ...pendingCookieOptions, maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** Sign out: POST only, from our own pages (Origin check), so a link or another site can't sign anyone out. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req.headers.get("origin"), [authOrigin(req), req.nextUrl.origin])) {
    return new NextResponse("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const form = await req.formData().catch(() => null);
  return signOut(req, (form?.get("next") as string | null) ?? req.nextUrl.searchParams.get("next"));
}

/** GET never ends a live session (old links, prefetches, other sites): it opens a page with a Sign out button.
 *  A session that is already dead (revoked, expired, or its account deleted) has nothing to sign out of, so its
 *  stale cookie is just cleared; the server pages redirect here when they find one. */
export async function GET(req: NextRequest) {
  if (req.headers.get("next-router-prefetch") || req.headers.get("purpose") === "prefetch"
    || req.headers.get("sec-purpose")?.includes("prefetch") || req.headers.get("rsc")) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const next = req.nextUrl.searchParams.get("next");
  const session = decodeSession(req.cookies.get(SESSION_COOKIE)?.value);
  const live = session && await webSessionActive(db(), session.sid, session.accountId).catch(() => true)
    && (await db().query("select 1 from spaces where account_id=$1 limit 1", [session.accountId]).catch(() => [1])).length > 0;
  if (live || (!session && req.cookies.get(PENDING_COOKIE)?.value)) {
    const res = NextResponse.redirect(new URL(confirmHref(next), req.url), 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
  return clearCookies(req, logoutTarget(next), { pending: false });
}
