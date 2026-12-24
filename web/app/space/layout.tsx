import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";
import { Shell } from "@/components/shell/Shell";
import { shellNotes } from "@/lib/notes";
import { getSetup } from "@/lib/setup";
import { db } from "@/lib/db";
import { APP_NAMES } from "../../../src/connect-apps";
import { connectedApps } from "../../../src/connect-status";
import { setupCoverage } from "../../../src/setup-progress";
import { isStorageError } from "../../../src/storage";
import { Outage } from "@/components/storage/Outage";
import "./notes.css";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const ctx = await requireCtx("/space", { persistName: true });
  let loaded;
  try {
    loaded = await Promise.all([
      inSpace(ctx, (tx) => shellNotes(tx, ctx.p)),
      getSetup(ctx.session.accountId),
      connectedApps(db(), ctx.session.accountId),
    ]);
  } catch (e) {
    // Zero Data Retention: the member's own database isn't answering. Pause calmly instead of an error page.
    // The page below is never rendered, and /settings/storage (outside this layout) still loads.
    if (ctx.storage && isStorageError(e)) return <Outage spaceName={ctx.spaceName} provider={e.provider ?? ctx.storage} stage={e.stage} />;
    throw e;
  }
  const [navigation, setup, live] = loaded;
  // No way around setup: until one agent has connected, the space is the connect flow.
  if (!live.length && !setup.connected.length && !setup.completed_at && !setup.done_at && !setup.skipped_at) redirect("/start");
  const coverage = setupCoverage(setup, live);
  const name = ctx.session.name?.trim() || ctx.session.email?.split("@")[0] || "You";
  return <Shell account={ctx.p.accountId} spaceName={ctx.spaceName} storage={ctx.storage} user={{ name, initial: name[0]!.toUpperCase() }} {...navigation}
    coverage={coverage.visible ? { label: coverage.label, apps: coverage.blindSpots.map((app) => ({ app, name: APP_NAMES[app], href: `/connect?app=${app}` })) } : undefined}>
    <div className="workspace-content">{children}</div>
  </Shell>;
}
