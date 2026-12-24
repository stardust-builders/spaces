"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { SpacesMark } from "@/components/Brand";
import { Checks } from "@/components/storage/Checks";
import { probeChecks } from "@/components/storage/copy";
import { agentPrompt, CHOICES, DbGlyph, HANDOFF, STEPS, type Choice as Provider } from "@/components/storage/providers";
import { clearStorageIntent, testStorage, moveToOwnStorage } from "@/app/start/storage-actions";
import type { ProbeResult } from "../../../src/storage";
import "@/components/storage/zdr.css";

type Choice = "hosted" | "own";
type Mode = "agent" | "url";

/** Shows the user, host and database, never the password. */
function masked(raw: string) {
  try {
    const url = new URL(raw);
    if (url.password) url.password = "••••••••";
    return decodeURI(url.toString());
  } catch { return "••••••••"; }
}

/** Onboarding: where should your notes live? Spaces Hosted needs nothing; your own database is tested before anything moves. */
export function StorageStep({ fromCookie }: { fromCookie: boolean }) {
  const router = useRouter();
  const [choice, setChoice] = useState<Choice>("own");
  const [mode, setMode] = useState<Mode>("agent");
  const [provider, setProvider] = useState<Provider>("Neon");
  const [url, setUrl] = useState("");
  const [editing, setEditing] = useState(true);
  const [result, setResult] = useState<ProbeResult | null>(null);
  const [busy, setBusy] = useState<"test" | "use" | "leave" | null>(null);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const verified = result?.ok === true && !editing;

  // The choice was carried here (sign-up or a link): it has done its job. Keep the step on refresh via the URL.
  useEffect(() => {
    void clearStorageIntent().catch(() => {});
    if (fromCookie) router.replace("/start?storage=byo", { scroll: false });
    title.current?.focus();
  }, [fromCookie, router]);

  async function test() {
    const raw = url.trim();
    if (!raw) { input.current?.focus(); setMessage("Paste your Postgres connection URL first."); return; }
    setBusy("test"); setMessage(""); setResult(null);
    try {
      const r = await testStorage(raw);
      if (!r) setMessage("Couldn’t check right now. Try again in a minute.");
      else { setResult(r); if (r.ok) setEditing(false); }
    } catch { setMessage("Connection lost. Test again."); }
    finally { setBusy(null); }
  }

  async function use() {
    setBusy("use"); setMessage("");
    try {
      const error = await moveToOwnStorage(url.trim());
      if (error) { setMessage(error); setBusy(null); return; }
      window.location.assign("/start");
    } catch { setMessage("Connection lost. Refresh to see where your notes are."); setBusy(null); }
  }

  async function keepHosted() {
    setBusy("leave");
    await clearStorageIntent().catch(() => {});
    router.push("/start?step=1");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(agentPrompt(provider));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setMessage("Couldn’t copy. Open “See the prompt” and copy it yourself."); }
  }

  const field = <div className="ob-field">
    <label htmlFor="ob-url">Postgres connection URL</label>
    <div className="sp-input-row">
      {verified
        ? <button type="button" className="sp-input ob-url-ok" onClick={() => { setEditing(true); setResult(null); setTimeout(() => input.current?.focus()); }}
            aria-label="Connection URL tested. Edit it">
            <Icon name="lock" size={16} /><span className="ob-url-text">{masked(url)}</span>
          </button>
        : <span className="sp-input">
            <Icon name="lock" size={16} />
            <input id="ob-url" ref={input} type="password" autoComplete="off" spellCheck={false} placeholder="postgresql://user:••••@host/db"
              value={url} disabled={!!busy} onChange={(e) => { setUrl(e.target.value); setResult(null); setMessage(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void test(); } }} />
          </span>}
      <button type="button" className={`btn btn-secondary sp-test${verified ? " is-ok" : ""}`} disabled={!!busy || verified} onClick={test}>
        {busy === "test" ? <><span className="spin" aria-hidden="true" />Testing</> : verified ? <><Icon name="check" size={15} />Tested</> : "Test"}
      </button>
    </div>
    {!result && <small className="ob-hint"><Icon name="info" size={14} />Paste it here, never in a chat. Stored encrypted.</small>}
  </div>;

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      <button type="button" className="wizard-skip-link" onClick={keepHosted} disabled={!!busy}>Back</button>
    </header>
    <main className="invite-card wizard-card ob-storage" id="main">
      <h1 tabIndex={-1} ref={title}>Where should your notes live?</h1>
      <p className="invite-intro">Every app works the same. You can switch later.</p>

      <div className="ob-choices" role="radiogroup" aria-label="Where your notes live">
        <div className={`ob-choice${choice === "hosted" ? " on" : ""}`}>
          <button type="button" className="ob-choice-h" role="radio" aria-checked={choice === "hosted"} disabled={!!busy} onClick={() => setChoice("hosted")}>
            <span className="ob-tile"><SpacesMark size={20} /></span>
            <span className="ob-choice-t"><b>Spaces Hosted <em className="plain">Default</em></b><small>Ready now. Nothing to set up.</small></span>
            <span className="ob-radio" aria-hidden="true"><Icon name="check" size={12} strokeWidth={2.4} /></span>
          </button>
        </div>
        <div className={`ob-choice${choice === "own" ? " on" : ""}`}>
          <button type="button" className="ob-choice-h" role="radio" aria-checked={choice === "own"} disabled={!!busy} onClick={() => setChoice("own")}>
            <span className="ob-tile dark"><Icon name="lock" size={18} /></span>
            <span className="ob-choice-t"><b>Your own database <em>Zero Data Retention</em></b><small>Spaces never stores your notes.</small></span>
            <span className="ob-radio" aria-hidden="true"><Icon name="check" size={12} strokeWidth={2.4} /></span>
          </button>
          {choice === "own" && <div className="ob-body">
            {!verified && <div className="ob-providers" role="radiogroup" aria-label="Database provider">
              {CHOICES.map((c) => <button key={c.id} type="button" role="radio" aria-checked={provider === c.id}
                className={provider === c.id ? "on" : ""} onClick={() => setProvider(c.id)}>
                <span className={`ob-pmark ob-pmark-${c.mark}`} aria-hidden="true">{c.mark === "P" ? <DbGlyph size={14} /> : c.mark}</span>
                <span className="ob-pname">{c.id}{c.badge && <em>{c.badge}</em>}</span>
              </button>)}
            </div>}
            {!verified && <div className="ob-seg" role="tablist" aria-label="How to get a database">
              <button type="button" role="tab" aria-selected={mode === "agent"} className={mode === "agent" ? "on" : ""} onClick={() => setMode("agent")}>
                <Icon name="sparkle" size={15} />Use my AI agent</button>
              <button type="button" role="tab" aria-selected={mode === "url"} className={mode === "url" ? "on" : ""} onClick={() => setMode("url")}>
                <Icon name="link" size={15} />I have a URL</button>
            </div>}
            {!verified && mode === "agent" && <div className="ob-agent" role="tabpanel">
              <div className="ob-agent-top">
                <span className="ob-agent-ic" aria-hidden="true"><Icon name="sparkle" size={16} /></span>
                <p>Give this prompt to your favorite AI agent.</p>
              </div>
              <ol className="ob-mini">
                <li><i>1</i>{HANDOFF[provider][0]}</li>
                <li><i>2</i>{HANDOFF[provider][1]}</li>
                <li><i>3</i>Paste it below and test</li>
              </ol>
              <button type="button" className={`btn btn-secondary${copied ? " is-copied" : ""}`} onClick={copy}>
                <Icon name={copied ? "check" : "copy"} size={16} />{copied ? "Copied" : "Copy setup prompt"}
              </button>
              <details className="ob-prompt"><summary>See the prompt</summary><p>{agentPrompt(provider)}</p></details>
            </div>}
            {!verified && mode === "url" && <ol className="ob-steps" role="tabpanel" aria-label={`${provider} steps`}>
              {STEPS[provider].map((step, i) => <li key={`${provider}${i}`}><i>{i + 1}</i><span>{step}</span></li>)}
            </ol>}
            {field}
            {result && <Checks checks={probeChecks(result)} />}
            {verified && <p className="ob-move"><Icon name="check" size={16} />
              <span>Spaces copies your space to {result.provider === "Postgres" ? "your database" : result.provider}, checks it, then deletes its own copy.</span></p>}
          </div>}
        </div>
      </div>

      {message && <p className="ob-msg" role="alert"><Icon name="info" size={16} />{message}</p>}
      <div className="wizard-actions wizard-continue">
        {choice === "hosted"
          ? <button className="btn btn-primary btn-lg" type="button" disabled={!!busy} onClick={keepHosted}>Continue with Spaces Hosted</button>
          : verified
            ? <button className="btn btn-primary btn-lg" type="button" disabled={!!busy} onClick={use} aria-busy={busy === "use"}>
                {busy === "use" ? <><span className="spin" aria-hidden="true" />Moving your space…</> : "Use my database and continue"}
              </button>
            : <button className="btn btn-primary btn-lg" type="button" disabled>Test the connection to continue</button>}
      </div>
      {choice === "own" && <button type="button" className="ob-later" onClick={keepHosted} disabled={!!busy}>Not now, keep Spaces Hosted</button>}
    </main>
  </div>;
}
