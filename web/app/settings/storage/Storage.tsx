"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { SpacesMark } from "@/components/Brand";
import { Checks } from "@/components/storage/Checks";
import { CONSOLE, noAnswer, probeChecks } from "@/components/storage/copy";
import { agentPrompt, CHOICES, DbGlyph, STEPS, type Choice } from "@/components/storage/providers";
import type { Health, ProbeResult, StorageStage } from "../../../../src/storage";
import { changeStorage, checkHealth, clearIntent, testUrl, updateUrl } from "./actions";

export interface Connection {
  provider: string; host: string; database: string; region: string | null; tls: boolean; health: Health;
}

const ext = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label}</a>;
const mark = (provider: string) => provider === "Neon" ? "N" : provider === "Supabase" ? "S" : "P";
const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;
const dbName = (provider: string) => provider === "Postgres" ? "your database" : provider;

/** Where a pause usually comes from, per provider: what to expect, before it happens. */
const SLEEP: Record<string, string> = {
  Neon: "Neon’s free plan sleeps when idle. The first answer after a break may take a second.",
  Supabase: "Supabase may pause free projects that sit unused. Restore it in the dashboard.",
  Postgres: "After a restart, the first answer may take a second.",
};

export default function Storage({ connection, intent }: { connection: Connection | null; intent: boolean }) {
  useEffect(() => { if (intent) void clearIntent().catch(() => {}); }, [intent]);
  if (!connection) return <Hosted />;
  return connection.health.ok ? <Connected c={connection} /> : <Paused c={connection} />;
}

/* ------------------------------------------------------------ connected */

function ConnStats({ c, light }: { c: Connection; light?: boolean }) {
  const h = c.health;
  const stats: [string, ReactNode][] = [
    ...(c.region ? [["Region", c.region] as [string, ReactNode]] : []),
    ["Connection", c.tls ? "TLS verified" : "Local, no TLS"],
    ...(h.notes !== undefined ? [["Holding", `${plural(h.notes, "note")} · ${plural(h.topics ?? 0, "topic")}`] as [string, ReactNode]] : []),
    ["Last check", h.ok ? `Healthy · ${h.ms} ms` : noAnswer(h.failed)],
  ];
  return <div className={`zs-conn${light ? " is-light" : ""}`}>
    <div className="zs-conn-top">
      <span className={`sp-mark sp-mark-${mark(c.provider)}`} aria-hidden="true">{mark(c.provider) === "P" ? <DbGlyph /> : mark(c.provider)}</span>
      <div className="grow"><b>{c.provider}{c.database ? ` · ${c.database}` : ""}</b>{c.host && <code>{c.host}</code>}</div>
    </div>
    <dl className="zs-conn-stats" style={{ ["--n" as string]: stats.length }}>
      {stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={k === "Last check" && !h.ok ? "is-down" : undefined}>{v}</dd></div>)}
    </dl>
  </div>;
}

function Connected({ c }: { c: Connection }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [updating, setUpdating] = useState(false);
  async function test() {
    setBusy(true); setResult(null);
    try {
      const h = await checkHealth();
      setResult(!h ? { ok: false, text: "Couldn’t check right now" } : h.ok ? { ok: true, text: `Healthy · ${h.ms} ms, just now` } : { ok: false, text: `${noAnswer(h.failed)}. Refresh for details.` });
    } catch { setResult({ ok: false, text: "Connection lost" }); }
    finally { setBusy(false); }
  }
  return <>
    <section className="zs-hero" aria-labelledby="st-title">
      <div className="zs-hero-h">
        <span className="zs-hero-ic" aria-hidden="true"><Icon name="lock" size={22} strokeWidth={1.6} /></span>
        <div className="grow"><span className="sp-eyebrow">Where your notes live</span><h2 id="st-title">Zero Data Retention</h2></div>
        <span className="zs-live"><i aria-hidden="true" />Live</span>
      </div>
      <p className="zs-hero-lede">Your notes, history and search index live <b>only in {c.provider === "Postgres" ? "your own Postgres" : `your ${c.provider}`} database</b>. Spaces reads them in memory and never stores them.</p>
      <ConnStats c={c} />
      <div className="zs-actions">
        <button type="button" className="zs-btn zs-btn-l" onClick={test} disabled={busy}>
          {busy ? <span className="zdr-spin" aria-hidden="true" /> : <Icon name="refresh" size={16} />}Test connection
        </button>
        <a className="zs-btn zs-btn-g" href="/space/export" download><Icon name="download" size={16} />Download export</a>
        <button type="button" className="zs-btn zs-btn-g" aria-expanded={updating} aria-controls="sp-update" onClick={() => setUpdating(!updating)}>
          <Icon name="edit" size={16} />Update URL
        </button>
        <span className={`zs-result${result && !result.ok ? " is-bad" : ""}`} role="status">
          {result && <><Icon name={result.ok ? "check" : "info"} size={15} />{result.text}</>}
        </span>
      </div>
    </section>

    {updating && <UpdateUrl provider={c.provider} onCancel={() => setUpdating(false)} />}

    <section className="sp-sec" aria-labelledby="zs-where">
      <div className="sp-sec-h"><div>
        <h2 id="zs-where">What lives where</h2>
        <p>Spaces never writes notes anywhere else. There’s no hidden copy.</p>
      </div></div>
      <div className="zs-grid2">
        <div className="zs-box mine">
          <h3><span className="ic" aria-hidden="true"><Icon name="lock" size={15} /></span>In {c.provider === "Postgres" ? "your" : `your ${c.provider}`} database</h3>
          <ul>
            <li><Icon name="check" size={16} /><span><b>Notes and topics</b></span></li>
            <li><Icon name="check" size={16} /><span><b>Every revision</b>, so you can see and undo changes</span></li>
            <li><Icon name="check" size={16} /><span><b>Search index</b> your apps use to find notes</span></li>
          </ul>
        </div>
        <div className="zs-box theirs">
          <h3><span className="ic" aria-hidden="true"><SpacesMark size={16} /></span>Kept by Spaces</h3>
          <ul>
            <li><Icon name="check" size={16} /><span>Your account: name and email</span></li>
            <li><Icon name="check" size={16} /><span>Connected apps and access keys</span></li>
            <li><Icon name="check" size={16} /><span>Activity without content: which app, and when</span></li>
            <li><Icon name="check" size={16} /><span>Your connection URL, encrypted</span></li>
          </ul>
        </div>
      </div>
    </section>

    <section className="sp-sec" aria-labelledby="zs-pause">
      <div className="sp-sec-h"><div><h2 id="zs-pause">If your database pauses</h2><p>Nothing is lost. Here’s what to expect.</p></div></div>
      <div className="zs-calm">
        <div className="zs-calm-row"><Icon name="clock" size={18} /><p>{SLEEP[c.provider] ?? SLEEP.Postgres}</p></div>
        <div className="zs-calm-row"><Icon name="info" size={18} /><p>If {dbName(c.provider)} can’t be reached, your space pauses and apps say Spaces is unavailable. Nothing is saved halfway. It reopens by itself.</p></div>
      </div>
    </section>

    <ReturnToHosted provider={c.provider} />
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
  const down: Connection = { ...c, health: { ...c.health, failed } };
  return <>
    <section className="zs-hero is-down" aria-labelledby="st-title">
      <div className="zs-hero-h">
        <span className="zs-hero-ic" aria-hidden="true"><Icon name="alert" size={22} strokeWidth={1.6} /></span>
        <div className="grow"><span className="sp-eyebrow">Where your notes live</span><h2 id="st-title">Can’t reach your database</h2></div>
        <span className="zs-down-pill"><i className="zdr-dot warn" aria-hidden="true" />Paused</span>
      </div>
      <p className="zs-hero-lede">{c.provider === "Postgres" ? "Your database" : c.provider} isn’t answering ({noAnswer(failed).toLowerCase()}). Nothing was deleted. Your space reopens by itself when it’s back.</p>
      <ConnStats c={down} light />
    </section>

    <section className="sp-sec" aria-labelledby="zs-back">
      <div className="sp-sec-h"><div><h2 id="zs-back">Bring it back</h2><p>Most outages are a paused project or a changed password.</p></div></div>
      <ol className="sp-steps">
        <li><span aria-hidden="true">1</span><p>{consoleLink
          ? <>Open the {ext(consoleLink.href, c.provider === "Neon" ? "Neon console" : "Supabase dashboard")}. If the project is <b>{c.provider === "Neon" ? "Suspended" : "Paused"}</b>, {c.provider === "Neon" ? "resume it." : "restore it."}</>
          : <>Check your server is running and reachable over TLS.</>}</p></li>
        <li><span aria-hidden="true">2</span><p>New password? Paste the new URL below. Your notes stay put.</p></li>
        <li><span aria-hidden="true">3</span><p>Test again. Your space reopens when it passes.</p></li>
      </ol>
      <div className="sp-card">
        <UrlField label={<>New connection URL <span className="sp-opt">(optional)</span></>} button="Save URL" hint="Same database only. Stored encrypted." />
        <div className="sp-actions">
          <p className="sp-msg" role="status">
            {note ? <><Icon name="info" size={16} />{note}</> : <><span className="sp-spin" aria-hidden="true" />{checking ? "Checking now" : `Next automatic check in ${left} s`}</>}
          </p>
          <button type="button" className="btn btn-lg btn-primary" onClick={check} disabled={checking} aria-busy={checking}>
            {checking ? <><span className="spin" aria-hidden="true" />Testing</> : <><Icon name="refresh" size={16} />Test again</>}
          </button>
        </div>
      </div>
    </section>

    <ReturnToHosted provider={c.provider} />
  </>;
}

/* ------------------------------------------------------------ shared */

/** Replace the saved URL with one for the same database. Reloads on success. */
function UrlField({ label, button, hint }: { label: ReactNode; button: string; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    setBusy(true); setMessage("");
    try {
      const error = await updateUrl(input.current?.value ?? "");
      if (error) setMessage(error); else window.location.reload();
    } catch { setMessage("Connection lost. Your saved URL is unchanged."); }
    finally { setBusy(false); }
  }
  return <div className="sp-field">
    <label htmlFor="sp-url">{label}</label>
    <div className="sp-input-row">
      <span className="sp-input">
        <Icon name="lock" size={16} />
        <input id="sp-url" ref={input} type="password" autoComplete="off" spellCheck={false} placeholder="postgresql://user:••••@host/db" disabled={busy}
          onChange={() => setMessage("")} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }} />
      </span>
      <button type="button" className="btn btn-secondary sp-test" disabled={busy} onClick={save}>{busy ? <><span className="spin" aria-hidden="true" />Saving</> : button}</button>
    </div>
    {message ? <p className="sp-msg bad" role="alert"><Icon name="info" size={16} />{message}</p> : <small className="sp-hint">{hint}</small>}
  </div>;
}

function UpdateUrl({ provider, onCancel }: { provider: string; onCancel: () => void }) {
  return <section className="sp-card" id="sp-update" aria-label="Update connection URL">
    <UrlField label="New connection URL" button="Save URL"
      hint={`For a new password or endpoint on the same ${provider === "Postgres" ? "" : `${provider} `}database. Checked first, stored encrypted.`} />
    <button type="button" className="sp-cancel" onClick={onCancel}>Cancel</button>
  </section>;
}

function ReturnToHosted({ provider }: { provider: string }) {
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
  return <details className="zs-leave">
    <summary className="zs-leave-h">
      <span className="grow"><b>Return to Spaces Hosted</b>
        <small>Starts a fresh hosted space. Your {provider === "Postgres" ? "" : `${provider} `}data stays put.</small></span>
      <Icon name="chevronDown" size={18} />
    </summary>
    <div className="zs-leave-body">
      <label className="sp-confirm is-danger">
        <input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} />
        <span className="sp-box" aria-hidden="true"><Icon name="check" size={13} strokeWidth={2.6} /></span>
        <span><b>Start fresh.</b> My data stays in my database and won’t be copied back.</span>
      </label>
      <div className="sp-actions">
        <p className={`sp-msg${message ? " bad" : ""}`} role="status">{message && <><Icon name="info" size={16} />{message}</>}</p>
        <button type="button" className="btn btn-lg btn-danger" disabled={!confirmed || busy} onClick={leave}>
          {busy ? <><span className="spin" aria-hidden="true" />Disconnect</> : "Disconnect"}
        </button>
      </div>
    </div>
  </details>;
}

/* ------------------------------------------------------------ hosted: connect */

function Hosted() {
  const [tab, setTab] = useState<Choice>("Neon");
  const [message, setMessage] = useState("");
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const raw = () => input.current?.value.trim() ?? "";

  async function test() {
    if (!raw()) { input.current?.focus(); setMessage("Paste your Postgres connection URL first."); return; }
    setBusy("test"); setMessage(""); setProbe(null);
    try {
      const r = await testUrl(raw());
      if (r) setProbe(r); else setMessage("Couldn’t check right now. Try again in a minute.");
    } catch { setMessage("Connection lost. Test again."); }
    finally { setBusy(null); }
  }
  async function connect() {
    setBusy("connect"); setMessage("");
    try {
      const result = await changeStorage("connect", raw(), confirmed);
      if (!result) window.location.reload();
      else setMessage(result);
    } catch { setMessage("Connection lost. Refresh to check."); }
    finally { setBusy(null); }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(agentPrompt(tab));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setMessage("Couldn’t copy. Select the prompt and copy it."); }
  }
  const status = <p className={`sp-msg${message ? " bad" : ""}${busy === "connect" ? " busy" : ""}`} role="status">
    {busy === "connect" ? <><span className="sp-spin" aria-hidden="true" />Copying and checking… Keep this page open.</>
      : message ? <><Icon name="info" size={16} />{message}</> : null}
  </p>;

  return <>
    <section className="sp-status" aria-labelledby="sp-status-title">
      <div className="sp-status-head">
        <span className="sp-status-ic" aria-hidden="true"><SpacesMark size={22} /></span>
        <div className="grow">
          <span className="sp-eyebrow">Where your notes live</span>
          <h2 id="sp-status-title">Spaces Hosted</h2>
        </div>
        <span className="sp-pill"><i aria-hidden="true" />Active</span>
      </div>
      <p className="sp-status-lede">Your notes are stored by Spaces. Connect your own Postgres to keep them yourself.</p>
      <dl className="sp-facts">
        <div><dt>Notes, history &amp; search index</dt><dd>Stored by Spaces</dd></div>
        <div><dt>Your own Postgres</dt><dd>Not connected</dd></div>
      </dl>
      <a className="sp-export" href="/space/export" download><Icon name="download" size={16} />Download a Markdown export</a>
    </section>

    <section className="sp-sec" aria-labelledby="sp-choose">
      <div className="sp-sec-h">
        <span className="sp-num" aria-hidden="true">1</span>
        <div><h2 id="sp-choose">Choose your database</h2><p>Any Postgres with pg_trgm works. Use a dedicated, empty database.</p></div>
      </div>
      <div className="sp-choices" role="group" aria-label="Database provider">{CHOICES.map(c =>
        <button key={c.id} type="button" className="sp-choice" aria-pressed={tab === c.id} onClick={() => setTab(c.id)}>
          <span className={`sp-mark sp-mark-${c.mark}`} aria-hidden="true">{c.id === "Any Postgres" ? <DbGlyph /> : c.mark}</span>
          <span className="sp-choice-t"><b>{c.id}</b>{c.badge && <em>{c.badge}</em>}</span>
          <small>{c.meta}</small>
          <span className="sp-radio" aria-hidden="true"><Icon name="check" size={12} strokeWidth={2.4} /></span>
        </button>)}
      </div>
      <ol className="sp-steps" aria-label={`${tab} setup steps`}>
        {STEPS[tab].map((s, i) => <li key={`${tab}${i}`}><span aria-hidden="true">{i + 1}</span><p>{s}</p></li>)}
      </ol>
      <div className="sp-agent">
        <div className="sp-agent-h">
          <span className="sp-agent-ic" aria-hidden="true"><Icon name="sparkle" size={18} /></span>
          <div className="grow">
            <h3>Set up with your AI agent</h3>
            <p>Give this prompt to your favorite AI agent.</p>
          </div>
          <button type="button" className={`btn btn-secondary sp-copy${copied ? " done" : ""}`} onClick={copy}>
            <Icon name={copied ? "check" : "copy"} size={16} />{copied ? "Copied" : "Copy prompt"}
          </button>
        </div>
        <blockquote className="sp-prompt" aria-label={`Agent prompt for ${tab}`}>{agentPrompt(tab)}</blockquote>
      </div>
    </section>

    <section className="sp-sec" aria-labelledby="sp-connect">
      <div className="sp-sec-h">
        <span className="sp-num" aria-hidden="true">2</span>
        <div>
          <h2 id="sp-connect">Connect securely</h2>
          <p>Spaces copies and checks every row before deleting its copy.</p>
        </div>
      </div>
      <div className="sp-card">
        <div className="sp-field">
          <label htmlFor="sp-url">Postgres connection URL</label>
          <div className="sp-input-row">
            <span className="sp-input">
              <Icon name="lock" size={16} />
              <input id="sp-url" ref={input} type="password" autoComplete="off" spellCheck={false} placeholder="postgresql://user:••••@host/db" disabled={!!busy}
                onChange={() => { setMessage(""); setProbe(null); setConfirmed(false); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void test(); } }} />
            </span>
            <button type="button" className="btn btn-secondary sp-test" disabled={!!busy} onClick={test}>
              {busy === "test" ? <><span className="spin" aria-hidden="true" />Testing</> : probe?.ok ? <><Icon name="check" size={15} />Tested</> : "Test connection"}
            </button>
          </div>
          {!probe && <small className="sp-hint">Paste it here, never in a chat. Stored encrypted.</small>}
        </div>
        {probe && <Checks checks={probeChecks(probe)} />}
        <label className="sp-confirm">
          <input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e => setConfirmed(e.target.checked)} />
          <span className="sp-box" aria-hidden="true"><Icon name="check" size={13} strokeWidth={2.6} /></span>
          <span><b>Move and delete.</b> Copy and check my notes, then delete Spaces’ copy. Old backups expire on schedule.</span>
        </label>
        <div className="sp-actions">
          {status}
          <button type="button" className="btn btn-lg btn-primary" disabled={!confirmed || !!busy} onClick={connect}>
            {busy === "connect" ? <><span className="spin" aria-hidden="true" />Connect &amp; Migrate</> : "Connect & Migrate"}
          </button>
        </div>
      </div>
    </section>
  </>;
}
