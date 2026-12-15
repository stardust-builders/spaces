import { NextResponse } from "next/server";
import { DAILY_APPS, isConnectApp } from "../../../../../src/connect-apps";
import { connectedApps, hasConnectedApp } from "../../../../../src/connect-status";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const app = params.get("app");
  const since = Date.parse(params.get("since") ?? "");
  // The checklist waits for ChatGPT to use Spaces in a chat.
  if (app === "all") return NextResponse.json({ apps: await connectedApps(db(), session.accountId, { forSetup: true }) }, { headers: { "cache-control": "no-store" } });
  // app=any: which supported app (if any) connected since then. Used by the copy-prompt setup screen.
  if (app === "any" && Number.isFinite(since) && since <= Date.now()) {
    for (const each of DAILY_APPS) {
      if (await hasConnectedApp(db(), session.accountId, each, new Date(since).toISOString())) {
        return NextResponse.json({ app: each }, { headers: { "cache-control": "no-store" } });
      }
    }
    return NextResponse.json({ app: null }, { headers: { "cache-control": "no-store" } });
  }
  if (!isConnectApp(app) || !Number.isFinite(since) || since > Date.now()) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  return NextResponse.json(
    { connected: await hasConnectedApp(db(), session.accountId, app, new Date(since).toISOString()) },
    { headers: { "cache-control": "no-store" } },
  );
}
