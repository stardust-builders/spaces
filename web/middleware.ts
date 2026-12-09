import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_WEB_URL, LEGACY_WEB_HOST, requestHost } from "../src/public-urls";

export function middleware(req: NextRequest) {
  if (process.env.REDIRECT_OLD_HOST !== "1" || requestHost(req) !== LEGACY_WEB_HOST) return;
  const destination = new URL(DEFAULT_WEB_URL);
  destination.pathname = req.nextUrl.pathname;
  destination.search = req.nextUrl.search;
  return NextResponse.redirect(destination, 308);
}

export const config = {
  matcher: ["/((?!(?:auth|api)(?:/|$)).*)"],
};
