import { NextResponse, type NextRequest } from "next/server";
import { PENDING_COOKIE, SESSION_COOKIE, pendingCookieOptions, sessionCookieOptions } from "@/lib/session";

export const dynamic = "force-dynamic";

function signOut(req: NextRequest, next: string | null) {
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
