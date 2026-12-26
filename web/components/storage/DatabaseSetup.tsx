"use client";

import { useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, TipLabel } from "@/components/ui/client";
import { Checks } from "./Checks";
import { probeChecks } from "./copy";
import { agentPrompt, CHOICES, ProviderMark, STEPS, type Choice } from "./providers";
import type { ProbeResult } from "../../../src/storage";
import "./zdr.css";

/** Shows the user, host and database, never the password. */
function masked(raw: string) {
  try {
    const url = new URL(raw);
    if (url.password) url.password = "••••••••";
    return decodeURI(url.toString());
  } catch { return "••••••••"; }
}

/** The connection URL input, the same everywhere it's asked for. */
export function UrlInput({ id, label, value, disabled, onChange, onEnter }: {
  id: string; label: string; value: string; disabled?: boolean; onChange: (value: string) => void; onEnter: () => void;
}) {
  return <>
    <TipLabel about="About the connection URL" tip="Paste it here, never in a chat. Spaces stores it encrypted."><label className="label" htmlFor={id}>{label}</label></TipLabel>
    <input id={id} className="input db-url" type="password" autoComplete="off" spellCheck={false} placeholder="postgresql://user:••••@host/db"
      value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }} />
  </>;
}

/**
 * Get a database and test its URL: shared by onboarding and Storage & privacy. Nothing moves here. Once the test
 * passes, `children` renders what the page does next with the tested URL.
 */
export function DatabaseSetup({ test, locked, children }: {
  test: (url: string) => Promise<ProbeResult | null>; locked: boolean;
  children: (url: string, provider: string) => ReactNode;
}) {
  const [choice, setChoice] = useState<Choice>("Neon");
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<ProbeResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const focusUrl = () => root.current?.querySelector<HTMLInputElement>("#db-url")?.focus();

  async function run() {
    if (testing) return;
    if (!url.trim()) { focusUrl(); setMessage("Paste your connection URL first."); return; }
    setTesting(true); setMessage(""); setResult(null);
    try {
      const r = await test(url.trim());
      if (r) setResult(r); else setMessage("Couldn’t check right now. Try again in a minute.");
    } catch { setMessage("Connection lost. Test again."); }
    finally { setTesting(false); }
  }

  if (result?.ok) return <div className="db-setup">
    <div className="db-tested">
      <code>{masked(url)}</code>
      <button type="button" className="textlink" disabled={locked} onClick={() => { setResult(null); setTimeout(focusUrl); }}>Change</button>
    </div>
    <Checks checks={probeChecks(result)} />
    {children(url.trim(), result.provider)}
  </div>;

  return <div className="db-setup" ref={root}>
    <div className="db-choices" role="radiogroup" aria-label="Database provider">
      {CHOICES.map((c) => <button key={c} type="button" role="radio" aria-checked={choice === c} onClick={() => setChoice(c)}>
        <ProviderMark provider={c} />{c}
      </button>)}
    </div>
    <div className="db-get">
      <p>Ask your AI agent to create the database.</p>
      <CopyButton key={choice} text={agentPrompt(choice)} label="Copy setup prompt" className="btn btn-secondary btn-lg btn-block" />
      <details><summary>See the prompt<Icon name="chevronDown" size={16} /></summary><p className="db-prompt">{agentPrompt(choice)}</p></details>
      <details><summary>Set it up yourself<Icon name="chevronDown" size={16} /></summary>
        <ol>{STEPS[choice].map((step, i) => <li key={`${choice}${i}`}>{step}</li>)}</ol></details>
    </div>
    <div className="db-field">
      <UrlInput id="db-url" label="Connection URL" value={url} disabled={testing} onEnter={run}
        onChange={(value) => { setUrl(value); setResult(null); setMessage(""); }} />
      {message && <p className="err-text" role="alert">{message}</p>}
      {result && <Checks checks={probeChecks(result)} />}
      <button type="button" className="btn btn-primary btn-lg btn-block" disabled={testing} aria-busy={testing} onClick={run}>
        {testing ? <><span className="spin" aria-hidden="true" />Testing</> : "Test connection"}
      </button>
    </div>
  </div>;
}
