import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_WEB_URL, LEGACY_WEB_HOST, requestHost } from "../src/public-urls";
import { STORAGE_INTENT } from "./lib/storage-intent";

export function middleware(req: NextRequest) {
  if (process.env.REDIRECT_OLD_HOST === "1" && requestHost(req) === LEGACY_WEB_HOST) {
    const destination = new URL(DEFAULT_WEB_URL);
    destination.pathname = req.nextUrl.pathname;
    destination.search = req.nextUrl.search;
    return NextResponse.redirect(destination, 308);
  }
  // "Start with your own database" (/security) survives sign-up and invite steps: /start opens the storage step
  // once the person arrives, then clears this. It carries no data, only the choice.
  if (req.nextUrl.pathname === "/start" && req.nextUrl.searchParams.get("storage") === "byo") {
    const res = NextResponse.next();
    res.cookies.set(STORAGE_INTENT, "byo", { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: 3600 });
    return res;
  }
}

export const config = {
  matcher: ["/((?!(?:auth|api)(?:/|$)).*)"],
};
