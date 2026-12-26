import { cookies } from "next/headers";
import { requireCtx } from "@/lib/space";
import { db } from "@/lib/db";
import { STORAGE_INTENT } from "@/lib/storage-intent";
import { BackLink } from "@/components/ui";
import { storageDetails } from "../../../../src/storage-switch";
import Storage from "./Storage";
import "@/components/storage/zdr.css";
import "../../space/settings.css";
import "./storage.css";

export const metadata = { title: "Storage & privacy · Spaces" };
export const dynamic = "force-dynamic";

// Outside the workspace layout so a paused database cannot block recovery. Only control-plane data and a
// health check that never throws are read here. ?connect=1 is the "use your own database" screen.
export default async function StoragePage({ searchParams }: { searchParams: Promise<{ connect?: string }> }) {
  const { p, storage } = await requireCtx("/settings/storage");
  const [details, jar, query] = await Promise.all([storage ? storageDetails(db(), p, true) : null, cookies(), searchParams]);
  const connection = details && {
    provider: details.provider, host: details.host, database: details.database, region: details.region,
    tls: details.host !== "127.0.0.1", health: details.health,
  };
  const connecting = !connection && query.connect === "1";
  return <div className="sp-page">
    <nav aria-label="Breadcrumb">
      {connecting ? <BackLink href="/settings/storage">Storage &amp; privacy</BackLink> : <BackLink href="/space/settings">Settings</BackLink>}
    </nav>
    <main className="sp" id="main">
      <h1>{connecting ? "Use your own database" : <>Storage &amp; privacy</>}</h1>
      <Storage connection={connection} connecting={connecting} intent={jar.get(STORAGE_INTENT)?.value === "byo"} />
    </main>
  </div>;
}
