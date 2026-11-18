import { redirect } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";

export default async function Profile() {
  const c = await requireCtx();
  const [d] = await inSpace(c, (tx) => tx.query("select id from documents where shape='profile' and status='active' limit 1"));
  redirect(d ? `/space/doc/${d.id}` : "/space");
}
