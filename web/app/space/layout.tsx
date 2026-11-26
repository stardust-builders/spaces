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
import "./notes.css";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const ctx = await requireCtx("/space", { persistName: true });
  const [navigation, setup, live] = await Promise.all([
    inSpace(ctx, (tx) => shellNotes(tx, ctx.p)),
    getSetup(ctx.session.accountId),
    connectedApps(db(), ctx.session.accountId),
  ]);
  // No way around setup: until one agent has connected, the space is the connect flow.
  if (!live.length && !setup.connected.length && !setup.completed_at && !setup.done_at && !setup.skipped_at) redirect("/start");
  const coverage = setupCoverage(setup, live);
  const name = ctx.session.name?.trim() || ctx.session.email?.split("@")[0] || "You";
  return <Shell account={ctx.p.accountId} spaceName={ctx.spaceName} user={{ name, initial: name[0]!.toUpperCase() }} {...navigation}
    coverage={coverage.visible ? { label: coverage.label, apps: coverage.blindSpots.map((app) => ({ app, name: APP_NAMES[app], href: "/start?step=5&from=agents" })) } : undefined}>
    <div className="workspace-content">{children}</div>
  </Shell>;
}
