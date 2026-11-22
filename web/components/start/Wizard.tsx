"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { APP_NAMES, isConnectApp, type ConnectApp } from "../../../src/connect-apps";
import { ConnectSteps } from "./ConnectSteps";
import { CHAT_LINKS } from "@/lib/connect";
import { CopyButton } from "@/components/ui/client";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";

const APP_MARKS: Record<ConnectApp, string> = {
  claude: "claude", chatgpt: "openai", cursor: "cube", grok: "grok", "claude-code": "claudecode", instinct: "plug", other: "plug",
};

const FIRST_NOTE = "Please remember in Spaces that I started using Spaces today, and that I like answers short and to the point.";

function useConnection(app: ConnectApp | null, since: string) {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!app) return;
    const abort = new AbortController();
    const query = new URLSearchParams({ app, since });
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch("/api/onboard/connection?" + query, { signal: abort.signal, cache: "no-store" });
        if (response.status === 401 || response.status === 400) return;
        if (response.ok && (await response.json()).connected && !abort.signal.aborted) {
          setConnected(true);
          return;
        }
      } catch {
        // Keep waiting through a brief network interruption.
      }
      if (!abort.signal.aborted) timer = setTimeout(check, document.hidden ? 8000 : 2000);
    };
    void check();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [app, since]);

  return connected;
}

export function Wizard({ app, since }: { app: ConnectApp | null; since: string }) {
  const [confirmed, setConfirmed] = useState(false);
  const connected = useConnection(confirmed ? null : app, since);
  const done = connected || confirmed;
  const doneTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!app) {
      const legacy = location.hash.slice(1).toLowerCase();
      const aliases: Record<string, ConnectApp> = { openai: "chatgpt", claudecode: "claude-code", vscode: "other", "vs-code": "other", code: "other" };
      const picked = isConnectApp(legacy) ? legacy : Object.hasOwn(aliases, legacy) ? aliases[legacy] : null;
      if (picked) location.replace(`/start?app=${picked}`);
      return;
    }
    const url = new URL(location.href);
    if (url.searchParams.get("since") !== since) {
      url.searchParams.set("since", since);
      history.replaceState(null, "", url);
    }
  }, [app, since]);

  useEffect(() => { if (done) doneTitle.current?.focus(); }, [done]);

  const name = app && app !== "other" ? APP_NAMES[app] : "your app";
  const prompt = app === "chatgpt" ? `@Spaces ${FIRST_NOTE}` : FIRST_NOTE;
  const chatLink = app && Object.hasOwn(CHAT_LINKS, app) ? CHAT_LINKS[app as keyof typeof CHAT_LINKS] : null;
  const step = done ? 3 : app ? 2 : 1;

  return (
    <div className="invite-shell wizard">
      <header className="invite-header">
        <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
        <Link className="btn btn-ghost" href="/space">{done ? "Your space" : "Skip for now"}</Link>
      </header>
      <main className="invite-card wizard-card" id="main">
        <div className="wizard-progress" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={3} aria-valuenow={step}>
          {[1, 2, 3].map((part) => <span key={part} className={part <= step ? "filled" : undefined} />)}
        </div>
        <div className="wizard-top">
          <p>Step {step} of 3</p>
          {app && !done && <Link className="btn btn-ghost" href="/start"><Icon name="chevronLeft" size={16} />Back</Link>}
        </div>
        {done ? (
          <>
            <h1 tabIndex={-1} ref={doneTitle}>You&apos;re set!</h1>
            <p className="invite-intro">{name === "your app" ? "Your app" : name} can now save notes and find them in Spaces.</p>
            <div className="wizard-actions">
              <Link className="btn btn-primary btn-lg" href="/space">Go to my space</Link>
              <Link className="btn btn-secondary btn-lg" href="/start">Connect another app</Link>
            </div>
            <details className="wizard-try">
              <summary>Try it</summary>
              <p>Send this message in {name}.</p>
              <blockquote>{prompt}</blockquote>
              <div className="wizard-actions">
                <CopyButton text={prompt} label="Copy message" className="btn btn-secondary" />
                {chatLink && <a className="btn btn-ghost" href={chatLink} target="_blank" rel="noopener noreferrer">Open {name}<Icon name="external" size={16} /></a>}
              </div>
            </details>
          </>
        ) : app ? (
          <>
            <h1>Connect {name}</h1>
            <div className="wizard-connect"><ConnectSteps app={app} /></div>
            <p className="wizard-wait" role="status"><span aria-hidden="true" />Waiting for {name} to connect…</p>
            <button className="btn btn-secondary invite-full" type="button" onClick={() => setConfirmed(true)}>I&apos;ve connected it</button>
          </>
        ) : (
          <>
            <h1>Which AI app do you use most?</h1>
            <p className="invite-intro">Start with one. You can add more anytime.</p>
            <div className="wizard-apps">
              {(Object.keys(APP_NAMES) as ConnectApp[]).map((id) => (
                <Link key={id} className={`btn ${id === "other" ? "btn-ghost wizard-other" : "btn-secondary"}`}
                  href={`/start?app=${id}`} prefetch={false}>
                  <span className={`wizard-app-icon wizard-app-${id}`} aria-hidden="true"><M id={APP_MARKS[id]} size={16} /></span>{APP_NAMES[id]}
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
      <Link className="btn btn-ghost wizard-help" href="/docs">Need help?</Link>
    </div>
  );
}
