import type { ReactNode } from "react";
import { requireCtx, inSpace } from "@/lib/space";
import { Shell } from "@/components/shell/Shell";
import { shellNotes } from "@/lib/notes";
import { getSetup, setupHref } from "@/lib/setup";
import "./notes.css";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const ctx = await requireCtx();
  const [navigation, setup] = await Promise.all([
    inSpace(ctx, (tx) => shellNotes(tx, ctx.p)),
    getSetup(ctx.session.accountId),
  ]);
  return <Shell account={ctx.p.accountId} spaceName={ctx.spaceName} {...navigation}
    continueStep={setup.step} continueHref={setup.step && !setup.done_at && !setup.skipped_at ? setupHref(setup.step, setup.app) : undefined}>
    <div className="workspace-content">{children}</div>
  </Shell>;
}
