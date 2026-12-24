"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { SpacesMark } from "@/components/Brand";
import { signOut } from "@/components/ui/client";
import { CONSOLE, likelyCause, noAnswer } from "./copy";
import { fetchHealth, RECONNECTED } from "./StorageStatus";
import type { StorageStage } from "../../../src/storage";
import "./zdr.css";
import "./outage.css";

const EVERY = 30;
const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const mark = (provider: string) => provider === "Neon" ? "N" : provider === "Supabase" ? "S" : "P";

/**
 * A member's own database isn't answering, so their space is paused. Calm, not an error: it says what is fine,
 * what isn't, the usual cause, and retries by itself. Storage & privacy lives outside the workspace and still loads.
 */
export function Outage({ spaceName, provider, stage }: { spaceName: string; provider: string; stage: StorageStage | null }) {
  const [failed, setFailed] = useState(stage);
  const [at, setAt] = useState<Date | null>(null);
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
    setAt(new Date());
    setLeft(EVERY);
    setChecking(false);
    busy.current = false;
  }, [provider]);

  useEffect(() => { setAt(new Date()); }, []);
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
      <nav aria-label="Account">
        <Link href="/settings/storage">Storage &amp; privacy</Link>
        <button type="button" onClick={() => signOut()}>Sign out</button>
      </nav>
    </header>
    <main className="out-main" id="main">
      <div className="out-art" aria-hidden="true">
        <div className="out-node"><span className="t"><SpacesMark size={24} /><i className="zdr-dot" /></span>Spaces</div>
        <div className="out-link"><span><Icon name="x" size={12} strokeWidth={2} /></span></div>
        <div className="out-node"><span className="t"><span className={`out-mark out-mark-${mark(provider)}`}>{mark(provider)}</span><i className="zdr-dot warn" /></span>Your {provider}</div>
      </div>
      <span className="out-eyebrow">Space paused</span>
      <h1>Your database isn’t answering</h1>
      <p className="out-lede">Spaces can’t reach <b>your {provider === "Postgres" ? "own Postgres" : provider} database</b>, so {spaceName} is paused. Nothing is lost: your notes are safe in {name}.</p>

      <ul className="out-checks" aria-label="Status">
        <li><span className="st" aria-hidden="true"><Icon name="check" size={14} strokeWidth={2.2} /></span>Spaces is online<small>Just now</small></li>
        <li><span className="st" aria-hidden="true"><Icon name="check" size={14} strokeWidth={2.2} /></span>Your connection settings are saved<small>Encrypted</small></li>
        <li><span className="st warn" aria-hidden="true"><Icon name="alert" size={13} strokeWidth={2} /></span>
          {provider === "Postgres" ? "Your database" : provider} didn’t respond<small>{noAnswer(failed)}{at ? ` · ${time(at)}` : ""}</small></li>
      </ul>

      <div className="out-likely">
        <Icon name="info" size={18} />
        <div><b>Usually this means</b> {likelyCause(provider, failed)}
          {consoleLink && <><br /><a href={consoleLink.href} target="_blank" rel="noreferrer">{consoleLink.label}<Icon name="external" size={13} /></a></>}
        </div>
      </div>

      <div className="out-actions">
        <button className="btn btn-primary btn-lg" type="button" onClick={retry} disabled={checking} aria-busy={checking}>
          {checking ? <><span className="spin" aria-hidden="true" />Checking</> : <><Icon name="refresh" size={16} />Try again</>}
        </button>
        <Link className="btn btn-secondary btn-lg" href="/settings/storage">Storage &amp; privacy</Link>
      </div>
      <p className="out-fine" aria-live="off">
        <span className="zdr-spin" aria-hidden="true" />
        {checking ? "Checking now." : `Retrying in ${left} s.`} Until then, apps say Spaces is unavailable.
      </p>
    </main>
  </div>;
}
