import type { ReactNode } from "react";
import { requireCtx } from "@/lib/space";
import { Shell } from "@/components/shell/Shell";

export const dynamic = "force-dynamic";

export default async function SpaceLayout({ children }: { children: ReactNode }) {
  const c = await requireCtx();
  return <Shell spaceName={c.spaceName} email={c.session.email} name={c.session.name}>{children}</Shell>;
}
