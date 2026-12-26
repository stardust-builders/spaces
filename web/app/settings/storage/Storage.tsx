"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Row } from "@/components/space/SettingsRows";
import { CONSOLE, noAnswer } from "@/components/storage/copy";
import { DatabaseSetup, UrlInput } from "@/components/storage/DatabaseSetup";
import { ProviderMark } from "@/components/storage/providers";
import type { Health, StorageStage } from "../../../../src/storage";
import { changeStorage, checkHealth, clearIntent, testUrl, updateUrl } from "./actions";

export interface Connection {
  provider: string; host: string; database: string; region: string | null; tls: boolean; health: Health;
}

const dbName = (provider: string) => provider === "Postgres" ? "your database" : `your ${provider} database`;
const Download = () => <Row href="/space/export" label="Download everything" download />;

/** Where a pause usually comes from, per provider: what to expect, before it happens. */
const SLEEP: Record<string, string> = {
  Neon: "Neon’s free plan sleeps when idle, so the first answer after a break may take a second.",
  Supabase: "Supabase may pause free projects that sit unused. Restore it in the dashboard.",
  Postgres: "After a restart, the first answer may take a second.",
};

export default function Storage({ connection, connecting, intent }: { connection: Connection | null; connecting: boolean; intent: boolean }) {
  useEffect(() => { if (intent) void clearIntent().catch(() => {}); }, [intent]);
  if (!connection) return connecting ? <Connect /> : <Hosted />;
  return connection.health.ok ? <Connected c={connection} /> : <Paused c={connection} />;
}

/* ------------------------------------------------------------ hosted */

function Hosted() {
  return <>
    <section className="list-card" aria-label="Where your notes are stored">
      <div className="st-row st-who st-static"><span className="st-grow"><b>Spaces Hosted</b><small>Your notes are stored by Spaces.</small></span></div>
      <Download />
    </section>
    <section className="sp-sec">
      <p>Keep your notes in your own Postgres instead. Spaces won’t store them.</p>
      <Link className="btn btn-primary btn-lg btn-block" href="/settings/storage?connect=1">Use your own database</Link>
    </section>
  </>;
}

function Connect() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  async function connect(url: string) {
    setBusy(true); setMessage("");
    try {
      const error = await changeStorage("connect", url, confirmed);
      if (error) setMessage(error); else window.location.assign("/settings/storage");
    } catch { setMessage("Connection lost. Refresh to check."); }
    finally { setBusy(false); }
  }
  return <DatabaseSetup test={testUrl} locked={busy}>
    {(url) => <>
      <Confirm checked={confirmed} disabled={busy} onChange={setConfirmed}>Copy and check my notes, then delete Spaces’ copy. Old backups expire on schedule.</Confirm>
      {message && <p className="err-text" role="alert">{message}</p>}
      <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!confirmed || busy} aria-busy={busy} onClick={() => connect(url)}>
        {busy ? <><span className="spin" aria-hidden="true" />Moving your notes</> : "Move my notes"}
      </button>
      {busy && <p role="status">Keep this page open.</p>}
    </>}
  </DatabaseSetup>;
}

/* ------------------------------------------------------------ connected */

function Details({ c }: { c: Connection }) {
  const h = c.health;
  const rows: [string, ReactNode][] = [
    ["Database", <span className="sp-db" key="db"><ProviderMark provider={c.provider} size={16} />{c.database || c.provider}</span>],
    ...(c.host ? [["Host", <code key="host">{c.host}</code>] as [string, ReactNode]] : []),
    ...(c.region ? [["Region", c.region] as [string, ReactNode]] : []),
    ["Connection", c.tls ? "TLS verified" : "Local, no TLS"],
    ["Last check", <span key="check" role="status" className={h.ok ? undefined : "is-down"}>{h.ok ? `Healthy, ${h.ms} ms` : noAnswer(h.failed)}</span>],
  ];
  return <dl className="list-card sp-details">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function Connected({ c }: { c: Connection }) {
  const [health, setHealth] = useState(c.health);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function test() {
    setBusy(true); setMessage("");
    try {
      const h = await checkHealth();
      if (h) setHealth(h); else setMessage("Couldn’t check right now.");
    } catch { setMessage("Connection lost."); }
    finally { setBusy(false); }
  }
  return <>
    <section className="sp-hero" aria-labelledby="st-title">
      <h2 id="st-title">Zero Data Retention</h2>
      <p>Your notes, history and search index live only in {dbName(c.provider)}. Spaces reads them in memory and never stores them.</p>
    </section>

    <section className="sp-sec" aria-label="Connection">
      <Details c={{ ...c, health }} />
      {message && <p className="err-text" role="alert">{message}</p>}
      <button type="button" className="btn btn-secondary btn-lg btn-block" onClick={test} disabled={busy} aria-busy={busy}>
        {busy && <span className="spin" aria-hidden="true" />}Test connection
      </button>
    </section>

    <section className="sp-sec">
      <h2 className="group-label">What Spaces keeps</h2>
      <p>Your name and email, connected apps and access keys, which app was used and when, and your connection URL, encrypted.</p>
    </section>
    <section className="sp-sec">
      <h2 className="group-label">If your database pauses</h2>
      <p>{SLEEP[c.provider] ?? SLEEP.Postgres} If it can’t be reached, your space pauses and reopens by itself. Nothing is lost or saved halfway.</p>
    </section>

    <section className="list-card" aria-label="Manage">
      <details>
        <summary className="st-row"><span className="st-grow">Update connection URL</span><Icon name="chevronDown" size={18} className="chev" /></summary>
        <div className="sp-form"><UpdateUrl label="New connection URL" /></div>
      </details>
      <Download />
      <ReturnToHosted />
    </section>
  </>;
}

/* ------------------------------------------------------------ paused */

const EVERY = 30;

function Paused({ c }: { c: Connection }) {
  const [left, setLeft] = useState(EVERY);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState<StorageStage | null>(c.health.failed);
  const [note, setNote] = useState("");
  const busy = useRef(false);
  const consoleLink = CONSOLE[c.provider];
  async function check() {
    if (busy.current) return;
    busy.current = true; setChecking(true); setNote("");
    try {
      const h = await checkHealth();
      if (h?.ok) { window.location.reload(); return; }
      if (h) setFailed(h.failed);
      else setNote("Couldn’t check right now.");
    } catch { setNote("Connection interrupted."); }
    setLeft(EVERY); setChecking(false); busy.current = false;
  }
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => {
      if (document.hidden) return s;
      if (s <= 1) { void check(); return EVERY; }
      return s - 1;
    }), 1000);
    return () => clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <>
    <section className="sp-hero is-down" aria-labelledby="st-title">
      <h2 id="st-title">Can’t reach your database</h2>
      <p>Nothing was deleted. Your space reopens by itself when {c.provider === "Postgres" ? "your database" : c.provider} answers.</p>
      <button type="button" className="btn btn-primary btn-lg btn-block" onClick={check} disabled={checking} aria-busy={checking}>
        {checking ? <><span className="spin" aria-hidden="true" />Testing</> : "Test again"}
      </button>
      <p role="status">{note || (checking ? "Checking now" : `Next automatic check in ${left} s`)}</p>
    </section>

    <section className="sp-sec">
      <h2 className="group-label">Bring it back</h2>
      <ul className="sp-fixes">
        <li>{consoleLink
          ? <>Open the <a className="textlink" href={consoleLink.href} target="_blank" rel="noreferrer">{c.provider === "Neon" ? "Neon console" : "Supabase dashboard"}</a>. If the project is {c.provider === "Neon" ? "suspended, resume it." : "paused, restore it."}</>
          : <>Check your server is running and reachable over TLS.</>}</li>
        <li>If the password changed, save the new URL here.</li>
      </ul>
      <UpdateUrl label="New connection URL" />
    </section>

    <Details c={{ ...c, health: { ...c.health, failed } }} />
    <section className="list-card" aria-label="Manage"><ReturnToHosted /></section>
  </>;
}

/* ------------------------------------------------------------ shared */

function Confirm({ checked, disabled, onChange, children }: { checked: boolean; disabled: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return <label className="sp-confirm"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
}

/** Replace the saved URL with one for the same database. Reloads on success. */
function UpdateUrl({ label }: { label: string }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    setBusy(true); setMessage("");
    try {
      const error = await updateUrl(url);
      if (error) setMessage(error); else window.location.reload();
    } catch { setMessage("Connection lost. Your saved URL is unchanged."); }
    finally { setBusy(false); }
  }
  return <div className="db-field">
    <UrlInput id="sp-url" label={label} value={url} disabled={busy} onEnter={save} onChange={(value) => { setUrl(value); setMessage(""); }} />
    {message && <p className="err-text" role="alert">{message}</p>}
    <button type="button" className="btn btn-secondary btn-lg btn-block" disabled={busy} aria-busy={busy} onClick={save}>{busy ? <><span className="spin" aria-hidden="true" />Saving</> : "Save URL"}</button>
  </div>;
}

function ReturnToHosted() {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function leave() {
    setBusy(true); setMessage("");
    try {
      const error = await changeStorage("disconnect", "", confirmed);
      if (error) setMessage(error); else window.location.reload();
    } catch { setMessage("Connection lost. Refresh to check."); }
    finally { setBusy(false); }
  }
  return <details>
    <summary className="st-row"><span className="st-grow">Return to Spaces Hosted</span><Icon name="chevronDown" size={18} className="chev" /></summary>
    <div className="sp-form">
      <Confirm checked={confirmed} disabled={busy} onChange={setConfirmed}>Start a fresh hosted space. My data stays in my database and won’t be copied back.</Confirm>
      {message && <p className="err-text" role="alert">{message}</p>}
      <button type="button" className="btn btn-danger btn-lg btn-block" disabled={!confirmed || busy} aria-busy={busy} onClick={leave}>
        {busy && <span className="spin" aria-hidden="true" />}Return to Spaces Hosted
      </button>
    </div>
  </details>;
}
