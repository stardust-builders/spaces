import { NextResponse } from "next/server";
import { appsUsedSince, setupHaul } from "../../../../../src/onboarding";
import { inSpace, requireCtx } from "@/lib/space";
import { getSession } from "@/lib/session";

/** What the connected apps have brought into the space since signup (note counts per app). Polled by the connect checklist. */
export async function GET() {
  if (!await getSession()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const ctx = await requireCtx();
  const haul = await inSpace(ctx, async (tx) => {
    const [account] = await (tx.control ?? tx).query<{ created_at: string | Date }>("select created_at from accounts where id=$1", [ctx.p.accountId]);
    const since = new Date(account?.created_at ?? Date.now() - 30 * 864e5).toISOString();
    return { ...await setupHaul(tx, since), used: await appsUsedSince(tx, since) };
  });
  return NextResponse.json({ total: haul.total, byApp: haul.byApp, used: haul.used },
    { headers: { "cache-control": "no-store" } });
}
