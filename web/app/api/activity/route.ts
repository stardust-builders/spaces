import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isConnectApp } from "../../../../src/connect-apps";
import { activity } from "@/lib/activity";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const query = new URL(req.url).searchParams;
  const app = query.get("app");
  return NextResponse.json(await activity(s.accountId, query.get("since") ?? undefined, isConnectApp(app) ? app : undefined), { headers: { "cache-control": "no-store" } });
}
