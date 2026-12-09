import { NextResponse } from "next/server";
import { isConnectApp } from "../../../../../src/connect-apps";
import { setupPreview } from "@/lib/setup";
import { inSpace, requireCtx } from "@/lib/space";
import { getSession } from "@/lib/session";

export async function GET(req: Request) {
  if (!await getSession()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const query = new URL(req.url).searchParams;
  const app = query.get("app");
  const since = Date.parse(query.get("since") ?? "");
  if ((app !== null && !isConnectApp(app)) || !Number.isFinite(since) || since > Date.now()) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const ctx = await requireCtx();
  const note = await inSpace(ctx, (tx) => setupPreview(tx, new Date(since).toISOString(), app ?? undefined));
  return NextResponse.json({ note },
    { headers: { "cache-control": "no-store" } });
}
