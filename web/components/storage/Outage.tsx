"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { SpacesMark } from "@/components/Brand";
import { ProviderMark } from "./providers";
import { signOut } from "@/components/ui/client";
import { CONSOLE, likelyCause, noAnswer } from "./copy";
import { fetchHealth, RECONNECTED } from "./StorageStatus";
import type { StorageStage } from "../../../src/storage";
import "./outage.css";

const EVERY = 30;

/**
 * A member's own database isn't answering, so their space is paused. Calm, not an error: it says the usual
 * cause and retries by itself. Storage & privacy lives outside the workspace and still loads.
 */
export function Outage({ spaceName, provider, stage }: { spaceName: string; provider: string; stage: StorageStage | null }) {
  const [failed, setFailed] = useState(stage);
  const [left, setLeft] = useState(EVERY);
  const [checking, setChecking] = useState(false);
  const busy = useRef(false);
  const name = provider === "Postgres" ? "your database" : provider;
  const consoleLink = CONSOLE[provider];

  const retry = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    try {
      const h = await fetchHealth();
      // Hosted again (switched elsewhere) or answering: reopen the space.
      if (!h || h.ok) {
        sessionStorage.setItem(RECONNECTED, provider);
        window.location.reload();
        return;
      }
      setFailed(h.failed as StorageStage);
    } catch { /* offline: keep the last known state */ }
    setLeft(EVERY);
    setChecking(false);
    busy.current = false;
  }, [provider]);

  useEffect(() => {
    const t = setInterval(() => setLeft((s) => {
      if (document.hidden) return s;
      if (s <= 1) { void retry(); return EVERY; }
      return s - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [retry]);

  return <div className="out-page">
    <header className="out-top">
      <span className="out-space"><SpacesMark size={20} /><span>{spaceName}</span></span>
      <button type="button" onClick={() => signOut()}>Sign out</button>
    </header>
    <main className="out-main" id="main">
      <div className="out-art" aria-hidden="true">
        <SpacesMark size={24} /><span className="out-link"><Icon name="x" size={14} strokeWidth={2.2} /></span><ProviderMark provider={provider} size={24} />
      </div>
      <h1>Your database isn’t answering</h1>
      <p className="out-lede">{spaceName} is paused until {name} is back. Nothing is lost.</p>
      <p className="out-lede">Usually this means {likelyCause(provider, failed)}</p>
      <div className="out-actions">
        <button className="btn btn-primary btn-lg btn-block" type="button" onClick={retry} disabled={checking} aria-busy={checking}>
          {checking ? <><span className="spin" aria-hidden="true" />Checking</> : "Try again"}
        </button>
        {consoleLink && <a className="btn btn-secondary btn-lg btn-block" href={consoleLink.href} target="_blank" rel="noreferrer">{consoleLink.label}</a>}
        <Link className="btn btn-secondary btn-lg btn-block" href="/settings/storage">Storage &amp; privacy</Link>
      </div>
      <p className="out-fine" aria-live="off">{checking ? "Checking now." : `${noAnswer(failed)}. Trying again in ${left} s.`}</p>
    </main>
  </div>;
}
