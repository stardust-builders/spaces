import type { NextRequest } from "next/server";
import { canonicalWebUrl, LEGACY_WEB_HOST, requestHost } from "../../src/public-urls";

export function authOrigin(req: NextRequest) {
  // Match the old callback to the host that owns its PKCE cookie.
  if (requestHost(req) === LEGACY_WEB_HOST) return `https://${LEGACY_WEB_HOST}`;
  const configured = process.env.PUBLIC_BASE_URL;
  return configured ? canonicalWebUrl(configured) : req.nextUrl.origin;
}
