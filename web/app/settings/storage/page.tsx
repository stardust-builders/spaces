import { cookies } from "next/headers";
import { requireCtx } from "@/lib/space";
import { db } from "@/lib/db";
import { SpacesMark } from "@/components/Brand";
import { STORAGE_INTENT } from "@/lib/storage-intent";
import { storageDetails } from "../../../../src/storage-switch";
import Storage from "./Storage";
import "@/components/storage/zdr.css";
import "./storage.css";

export const metadata = { title: "Storage & privacy · Spaces" };
export const dynamic = "force-dynamic";

// Outside the workspace layout so a paused database cannot block recovery. Only control-plane data and a
// health check that never throws are read here.
export default async function StoragePage() {
  const { p, storage } = await requireCtx("/settings/storage");
  const [details, jar] = await Promise.all([storage ? storageDetails(db(), p, true) : null, cookies()]);
  const connection = details && {
    provider: details.provider, host: details.host, database: details.database, region: details.region,
    tls: details.host !== "127.0.0.1", health: details.health,
  };
  return <div className="sp-page">
    <nav className="sp-top" aria-label="Breadcrumb">
      <a className="sp-home" href="/space" aria-label="Your space"><SpacesMark size={20} /></a>
      <a className="sp-back" href="/space/settings">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
        Settings
      </a>
    </nav>
    <main className="storage sp" id="main">
      <header className="sp-head">
        <span className="sp-eyebrow">Your data</span>
        <h1>Storage &amp; privacy</h1>
        <p>{connection ? "Your notes live in your own database." : "Choose where your notes live. Every app works the same."}</p>
      </header>
      <Storage connection={connection} intent={jar.get(STORAGE_INTENT)?.value === "byo"} />
    </main>
  </div>;
}
