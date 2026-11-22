import { NextResponse, type NextRequest } from "next/server";
import { PENDING_COOKIE, SESSION_COOKIE } from "@/lib/session";

export async function GET(req: NextRequest) {
  const next = req.nextUrl.searchParams.get("next") === "/activate" ? "/activate" : "/";
  const res = NextResponse.redirect(new URL(next, req.url));
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(PENDING_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
