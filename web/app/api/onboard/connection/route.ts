import { NextResponse } from "next/server";
import { isConnectApp } from "../../../../../src/connect-apps";
import { hasConnectedApp } from "../../../../../src/connect-status";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const app = params.get("app");
  const since = Date.parse(params.get("since") ?? "");
  if (!isConnectApp(app) || !Number.isFinite(since) || since > Date.now()) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  return NextResponse.json(
    { connected: await hasConnectedApp(db(), session.accountId, app, new Date(since).toISOString()) },
    { headers: { "cache-control": "no-store" } },
  );
}
