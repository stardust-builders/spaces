"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { StorageHealth } from "@/app/api/storage/health/route";
import { noAnswer } from "./copy";
import type { StorageStage } from "../../../src/storage";
import "./zdr.css";

type Live = Extract<StorageHealth, { hosted: false }>;

export async function fetchHealth(): Promise<Live | null> {
  const r = await fetch("/api/storage/health", { cache: "no-store" });
  if (!r.ok) return null;
  const body = await r.json() as StorageHealth;
  return body.hosted ? null : body;
}

const own = (provider: string) => provider === "Postgres" ? "Your database" : `Your ${provider}`;

/**
 * Home sidebar: a calm, always-there sign that memory lives in the member's own database. The page only renders
 * when that database answered, so it starts as connected; opening it runs a live check.
 */
export function SidebarStorage({ provider }: { provider: string }) {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<Live | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();
  const down = health ? !health.ok : false;

  async function check() {
    setChecking(true); setFailed(false);
    try { const h = await fetchHealth(); if (h) setHealth(h); else setFailed(true); }
    catch { setFailed(true); }
    finally { setChecking(false); }
  }

  useEffect(() => {
    if (!open) return;
    void check();
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const status = checking && !health ? "Checking…"
    : down ? noAnswer(health!.failed as StorageStage)
    : health ? `Connected · checked just now` : failed ? "Couldn’t check right now" : "Connected";

  return <div className="zdr-side-wrap" ref={wrap}>
    <button type="button" className={`zdr-side${open ? " is-open" : ""}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <span className="zdr-side-ic" aria-hidden="true"><Icon name="lock" size={15} strokeWidth={1.9} /></span>
      <span className="grow">
        <b>Zero Data Retention</b>
        <small><i className={`zdr-dot${down ? " warn" : ""}`} aria-hidden="true" />{own(provider)} · {down ? "not answering" : "connected"}</small>
      </span>
      <Icon name="chevronRight" size={15} />
    </button>
    {open && <div className="zdr-pop" id={id} role="dialog" aria-label="Zero Data Retention">
      <div className="zdr-pop-h">
        <span className="ob-tile dark" aria-hidden="true"><Icon name="lock" size={16} /></span>
        <div>
          <b>Zero Data Retention</b>
          <small className={down ? "is-down" : undefined} role="status">
            {checking && !health ? <span className="zdr-spin" aria-hidden="true" /> : <i className={`zdr-dot${down ? " warn" : ""}`} aria-hidden="true" />}{status}
          </small>
        </div>
      </div>
      <p>Your notes live only in {provider === "Postgres" ? "your own Postgres" : `your ${provider}`} database. Spaces keeps no copy.</p>
      <dl>
        <div><dt>Database</dt><dd>{provider}{health?.database ? ` · ${health.database}` : ""}</dd></div>
        {health?.region && <div><dt>Region</dt><dd>{health.region}</dd></div>}
        <div><dt>Response</dt><dd>{health?.ms != null ? `${health.ms} ms` : checking ? "…" : "—"}</dd></div>
      </dl>
      <p className="zdr-pop-fine">Read in memory only while an app uses your space.</p>
      <Link className="btn btn-secondary" href="/settings/storage">Storage &amp; privacy<Icon name="arrowRight" size={15} /></Link>
    </div>}
  </div>;
}

/** After an outage, the page that reopened says so once. */
export const RECONNECTED = "spaces:reconnected";
export function ReconnectedToast() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const provider = sessionStorage.getItem(RECONNECTED);
    if (provider === null) return;
    sessionStorage.removeItem(RECONNECTED);
    setText(provider);
    const t = setTimeout(() => setText(null), 5000);
    return () => clearTimeout(t);
  }, []);
  if (text === null) return null;
  return <div className="zdr-toast" role="status"><i className="zdr-dot" aria-hidden="true" />Reconnected<small>{text === "Postgres" ? "Your database" : text} is back.</small></div>;
}
