import { CONNECT_GUIDE } from "@/lib/connect-guide";

// Per-app connect details for agents; the setup prompt points here.
export const dynamic = "force-static";

export function GET() {
  return new Response(CONNECT_GUIDE, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
}
