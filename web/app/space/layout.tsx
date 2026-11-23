import type { ReactNode } from "react";
import { requireCtx, inSpace } from "@/lib/space";
import { Shell } from "@/components/shell/Shell";
import { shellNotes } from "@/lib/notes";
import { getSetup, setupHref } from "@/lib/setup";
import { db } from "@/lib/db";
import { APP_NAMES } from "../../../src/connect-apps";
import { connectedApps } from "../../../src/connect-status";
import { setupCoverage } from "../../../src/setup-progress";
import "./notes.css";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const ctx = await requireCtx();
  const [navigation, setup, live] = await Promise.all([
    inSpace(ctx, (tx) => shellNotes(tx, ctx.p)),
    getSetup(ctx.session.accountId),
    connectedApps(db(), ctx.session.accountId),
  ]);
  const coverage = setupCoverage(setup, live);
  return <Shell account={ctx.p.accountId} spaceName={ctx.spaceName} {...navigation}
    continueStep={setup.step === 1 ? 1 : 2} continueHref={setup.step && !setup.done_at && !setup.skipped_at && !setup.completed_at ? setupHref(setup.step, setup.app) : undefined}
    coverage={coverage.visible ? { label: coverage.label, apps: coverage.blindSpots.map((app) => ({ app, name: APP_NAMES[app], href: setupHref(2, app) })) } : undefined}>
    <div className="workspace-content">{children}</div>
  </Shell>;
}
