import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { webPrincipal } from "@/lib/space";
import { db } from "@/lib/db";
import { storageBudget } from "@/lib/storage";
import { storageDetails } from "../../../../../src/storage-switch";

export const dynamic = "force-dynamic";

export type StorageHealth = { hosted: true } | {
  hosted: false; provider: string; database: string; region: string | null; ok: boolean; ms: number | null; failed: string | null; checkedAt: string;
};

/** Live status of the signed-in member's own database (Home status row, outage page auto-retry). No URL or credentials. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = await webPrincipal(session.accountId);
  if (!p) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const headers = { "cache-control": "no-store" };
  if (!(await storageBudget(p.accountId))) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { ...headers, "retry-after": "60" } });
  const details = await storageDetails(db(), p);
  const body: StorageHealth = !details ? { hosted: true } : {
    hosted: false, provider: details.provider, database: details.database, region: details.region,
    ok: details.health.ok, ms: details.health.ms, failed: details.health.failed, checkedAt: new Date().toISOString(),
  };
  return NextResponse.json(body, { headers });
}
