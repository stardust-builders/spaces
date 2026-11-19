import type { ReactNode } from "react";
import { requireCtx, inSpace } from "@/lib/space";
import { reviewCount } from "@/lib/data";
import { Shell } from "@/components/shell/Shell";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const c = await requireCtx();
  const counts = await inSpace(c, async (tx) => {
    const [r] = await tx.query(
      `select (select count(*) from topics where status<>'archived' and slug<>'inbox')::int topics,
              (select count(*) from documents where shape='skill' and status='active')::int skills,
              (select count(*) from agents where agent_id not like 'web%' and agent_id <> 'system')::int agents`);
    return { ...r, review: await reviewCount(tx) };
  });
  return <Shell spaceName={c.spaceName} email={c.session.email} name={c.session.name} counts={counts}>{children}</Shell>;
}
