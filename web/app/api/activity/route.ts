import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { activity } from "@/lib/activity";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const since = new URL(req.url).searchParams.get("since") ?? undefined;
  return NextResponse.json(await activity(s.accountId, since), { headers: { "cache-control": "no-store" } });
}
