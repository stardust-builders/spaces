"use client";

import Link from "next/link";
import { SignedInAccount } from "@/components/invites/SignedInAccount";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SpacesMark } from "@/components/Brand";
import { DatabaseSetup } from "@/components/storage/DatabaseSetup";
import { clearStorageIntent, testStorage, moveToOwnStorage } from "@/app/start/storage-actions";

/** Onboarding, for people who asked for their own database: it's tested before anything moves. Spaces Hosted is one tap away. */
export function StorageStep({ fromCookie, email }: { fromCookie: boolean; email: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"use" | "leave" | null>(null);
  const [message, setMessage] = useState("");
  const title = useRef<HTMLHeadingElement>(null);

  // The choice was carried here (sign-up or a link): it has done its job. Keep the step on refresh via the URL.
  useEffect(() => {
    void clearStorageIntent().catch(() => {});
    if (fromCookie) router.replace("/start?storage=byo", { scroll: false });
    title.current?.focus();
  }, [fromCookie, router]);

  async function use(url: string) {
    setBusy("use"); setMessage("");
    try {
      const error = await moveToOwnStorage(url);
      if (error) { setMessage(error); setBusy(null); return; }
      window.location.assign("/start");
    } catch { setMessage("Connection lost. Refresh to see where your notes are."); setBusy(null); }
  }

  async function keepHosted() {
    setBusy("leave");
    await clearStorageIntent().catch(() => {});
    router.push("/start?step=1");
  }

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      <button type="button" className="wizard-skip-link" onClick={keepHosted} disabled={!!busy}>Back</button>
    </header>
    <SignedInAccount email={email} />
    <main className="invite-card wizard-card ob-storage" id="main">
      <h1 tabIndex={-1} ref={title}>Use your own database</h1>
      <p className="invite-intro">Spaces never stores your notes. You can switch later.</p>
      <DatabaseSetup test={testStorage} locked={!!busy}>
        {(url, provider) => <>
          <p>Spaces copies your space to {provider === "Postgres" ? "your database" : provider}, checks it, then deletes its own copy.</p>
          {message && <p className="err-text" role="alert">{message}</p>}
          <button className="btn btn-primary btn-lg btn-block" type="button" disabled={!!busy} onClick={() => use(url)} aria-busy={busy === "use"}>
            {busy === "use" ? <><span className="spin" aria-hidden="true" />Moving your space…</> : "Use my database"}
          </button>
        </>}
      </DatabaseSetup>
      <button type="button" className="btn btn-ghost btn-block" onClick={keepHosted} disabled={!!busy}>Keep Spaces Hosted</button>
    </main>
  </div>;
}
