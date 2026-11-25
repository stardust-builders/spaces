"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { SETUP_PROMPT } from "@/lib/config";
import { SpacesMark } from "@/components/Brand";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/client";
import { OnboardPill } from "@/components/space/HomeClient";

/** Signup's only setup step (Onboarding and Rules plan, Change 5): copy one prompt, paste it into any agent. */
export function ConnectPrompt({ connected: initial }: { connected: ConnectApp[] }) {
  const router = useRouter();
  const toast = useToast();
  const [since] = useState(() => new Date(Date.now() - 1000).toISOString());
  const [joined, setJoined] = useState<ConnectApp | null>(null);
  const [pending, setPending] = useState(false);

  // Watch for the first agent that connects after this page opened.
  useEffect(() => {
    if (joined) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const r = await fetch("/api/onboard/connection?" + new URLSearchParams({ app: "any", since }), { signal: abort.signal, cache: "no-store" });
        const { app } = r.ok ? await r.json() as { app?: ConnectApp | null } : { app: null };
        if (app && !abort.signal.aborted) { setJoined(app); return; }
      } catch { /* keep watching through brief network drops */ }
      if (!abort.signal.aborted) timer = setTimeout(check, document.hidden ? 6000 : 2000);
    }
    void check();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [joined, since]);

  async function finish() {
    setPending(true);
    try {
      const r = await fetch("/api/onboard/progress", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: joined || initial.length ? "done" : "skip" }) });
      if (!r.ok) throw new Error();
      router.push("/space");
    } catch {
      setPending(false);
      toast("We couldn't save that. Try again.", true);
    }
  }

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
    </header>
    <main className="invite-card wizard-card connect-prompt" id="main">
      <h1>Connect your agent</h1>
      <p className="invite-intro">Copy this prompt and paste it into Claude, ChatGPT, Cursor or any AI app you use. Your agent connects Spaces and sets itself up. It takes about a minute.</p>
      <div className="connect-prompt-copy"><OnboardPill size="lg" label="Copy setup prompt" /></div>
      <details className="connect-prompt-text">
        <summary>See the prompt</summary>
        <pre>{SETUP_PROMPT}</pre>
      </details>
      <p className={`wizard-wait${joined ? " is-done" : ""}`} role="status">
        {joined ? <><Icon name="check" size={15} />{APP_NAMES[joined]} is connected. Paste the prompt into another app, or open your space.</>
          : <><span aria-hidden="true" />Waiting for your agent to connect…</>}
      </p>
      <button className={`btn ${joined ? "btn-primary" : "btn-ghost"} btn-lg invite-full`} type="button" disabled={pending} onClick={finish}>
        {joined ? "Open my space" : "Skip for now"}
      </button>
    </main>
    <Link className="btn btn-ghost wizard-help" href="/docs">Need help?</Link>
  </div>;
}
