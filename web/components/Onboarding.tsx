"use client";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { CopyButton } from "./Copy";
import { M } from "./Marks";
import { MCP_URL, SETUP_PROMPT } from "@/lib/config";
import type { SpaceState } from "@/lib/spaces";

const AGENTS = ["ChatGPT", "Claude", "Claude Code", "Grok", "Cursor"];
const USES = [["work", "Work"], ["personal", "Personal"], ["both", "Both"]] as const;
const agentLabel = (id: string) => id.replace(/^oauth:?/, "").replace(/^client_\w{6,}$/, "Connected agent") || "Connected agent";

export default function Onboarding({ state, defaultName, email }: { state: SpaceState; defaultName: string; email: string | null }) {
  const [name, setName] = useState(defaultName);
  const [use, setUse] = useState<string>(state.about.use ?? "both");
  const [topics, setTopics] = useState<string[]>(state.topics);
  const [draft, setDraft] = useState("");
  const [agents, setAgents] = useState<string[]>(state.about.agents ?? []);
  const [saved, setSaved] = useState(state.onboarded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const addTopic = () => {
    const t = draft.replace(/,/g, " ").trim();
    if (t && !topics.some((x) => x.toLowerCase() === t.toLowerCase())) setTopics([...topics, t]);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTopic(); }
    if (e.key === "Backspace" && !draft && topics.length) setTopics(topics.slice(0, -1));
  };
  const dirty = () => setSaved(false);

  async function save() {
    setBusy(true); setError("");
    const all = draft.trim() ? [...topics, draft.trim()] : topics;
    if (draft.trim()) { setTopics(all); setDraft(""); }
    const r = await fetch("/api/onboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ spaceName: name, use, topics: all, agents }) });
    setBusy(false);
    if (r.ok) setSaved(true);
    else setError(r.status === 401 ? "Your session expired. Sign in again." : "Couldn't save. Try again.");
  }

  const step = saved ? 3 : name.trim() ? 2 : 1;
  const S = (n: number, label: string) => (
    <span className={step > n ? "done" : step === n ? "on" : ""}><i>{step > n ? "✓" : n}</i>{label}</span>
  );

  return (
    <div className="onb">
      <div className="opage">
        <nav className="onav">
          <Link className="ologo serif" href="/"><i />Spaces</Link>
          <div className="stepper">{S(1, "Name")}{S(2, "About you")}{S(3, "Connect agents")}</div>
          <a className="signout" href="/auth/logout" title={email ?? undefined}>Sign out</a>
        </nav>
        <div className="grid">
          <form className="card" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <h1 className="serif">{state.onboarded ? "Your space" : "Create your space"}</h1>
            <p className="mut" style={{ marginTop: 6 }}>A few answers so your agents don&apos;t start from zero.</p>
            <label htmlFor="n">Name your space</label>
            <input id="n" className="field serif" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); dirty(); }} />
            <label id="use-l">What will you use it for?</label>
            <div className="opts" role="radiogroup" aria-labelledby="use-l">
              {USES.map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={use === v} className={`opt${use === v ? " on" : ""}`} onClick={() => { setUse(v); dirty(); }}>{l}</button>
              ))}
            </div>
            <label htmlFor="t">What are you working on these days?</label>
            <div className="tags">
              {topics.map((t) => (
                <span key={t} className="tag">{t}{!state.topics.includes(t) && <button type="button" aria-label={`Remove ${t}`} onClick={() => { setTopics(topics.filter((x) => x !== t)); dirty(); }} style={{ border: 0, background: "none", marginLeft: 6, cursor: "pointer", color: "#8a5a3c" }}>×</button>}</span>
              ))}
              <input id="t" className="tagin" placeholder={topics.length ? "+ add topic" : "e.g. Product launch, Hiring, Marathon"} value={draft}
                onChange={(e) => { setDraft(e.target.value); dirty(); }} onKeyDown={onKey} onBlur={addTopic} />
            </div>
            <label id="ag-l">Which agents do you use?</label>
            <div className="opts" role="group" aria-labelledby="ag-l">
              {AGENTS.map((a) => (
                <button key={a} type="button" aria-pressed={agents.includes(a)} className={`opt${agents.includes(a) ? " on" : ""}`}
                  onClick={() => { setAgents(agents.includes(a) ? agents.filter((x) => x !== a) : [...agents, a]); dirty(); }}>{a}</button>
              ))}
            </div>
            <div className="foot">
              {error ? <span className="err">{error}</span> : <span className="mut">Saved in your space as <code style={{ fontSize: 12.5 }}>profile.md</code></span>}
              <button className="obtn" disabled={busy || !name.trim()}>{busy ? "Saving…" : saved ? "Saved ✓" : "Save & continue"}</button>
            </div>
          </form>
          <div className="card" style={{ opacity: saved ? 1 : 0.92 }}>
            <h2 className="serif">Connect your agents</h2>
            <p className="mut" style={{ marginTop: 4 }}>Paste one prompt into your coding agent. It sets up Spaces and signs in for you.</p>
            <div className="prompt">
              <div className="ph"><span className="lbl">For coding agents</span>
                <span className="marks"><M id="claude" size={14} color="#d9673e" /><M id="openai" size={14} /><M id="grok" size={12} /><M id="cube" size={14} color="#4a5578" /></span></div>
              <pre>{SETUP_PROMPT}</pre>
              <CopyButton className="obtn big" text={SETUP_PROMPT} label="Copy prompt" />
            </div>
            <div className="or"><span>or add it to a chat app</span></div>
            <div className="url"><code>{MCP_URL}</code><CopyButton className="ocopy" text={MCP_URL} label="Copy URL" /></div>
            <div className="hints">
              <div><M id="openai" size={14} /><b>ChatGPT</b><span>Settings → Apps → Developer mode → Create app</span></div>
              <div><M id="claude" size={14} color="#d9673e" /><b>Claude</b><span>Settings → Connectors → Add custom connector</span></div>
            </div>
            <div className="status">
              {state.agents.length
                ? state.agents.map((a) => <span key={a} className="ok">{agentLabel(a)} connected</span>)
                : <span>No agents connected yet. They&apos;ll show up here after their first call.</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
