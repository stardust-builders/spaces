"use client";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { Icon } from "./ui/Icon";
import { ConnectGuide } from "./start/ConnectGuide";
import LiveCheck, { useActivity } from "./LiveCheck";
import type { SpaceState } from "@/lib/spaces";

const USES = [["work", "Work"], ["personal", "Personal life"], ["both", "Both"]] as const;

/** /start. Not yet set up: step 1 (about you) then step 2 (connect). Already set up: just "Connect another agent". */
export default function Onboarding({ state, onboarded, defaultName, email }: { state: SpaceState; onboarded: boolean; defaultName: string; email: string | null }) {
  const [step, setStep] = useState<1 | 2>(onboarded ? 2 : 1);
  const [name, setName] = useState(defaultName);
  const [about, setAbout] = useState(state.about.aboutLine ?? "");
  const [use, setUse] = useState<string>(state.about.use ?? "both");
  const [topics, setTopics] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const activity = useActivity(step === 2);

  const addTopic = () => {
    const t = draft.replace(/,/g, " ").trim();
    if (t && !topics.some((x) => x.toLowerCase() === t.toLowerCase()) && topics.length < 8) setTopics([...topics, t]);
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTopic(); }
    if (e.key === "Backspace" && !draft && topics.length) setTopics(topics.slice(0, -1));
  };

  async function save() {
    setBusy(true); setError("");
    const all = draft.trim() ? [...topics, draft.trim()] : topics;
    const first = name.trim().split(/\s+/)[0];
    const r = await fetch("/api/onboard", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ spaceName: first ? `${first}'s space` : "My space", name: name.trim(), about, use, topics: all, agents: [] }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { setTopics(all); setDraft(""); setStep(2); window.scrollTo({ top: 0 }); }
    else setError(r?.status === 401 ? "Your session expired. Sign in again." : "Couldn't save. Check your connection and try again.");
  }

  return (
    <div className="onb">
      <header className="onb-nav">
        <Link className="logo" href={onboarded ? "/space" : "/"}><i />Spaces</Link>
        {!onboarded && (
          <ol className="stepper" aria-label="Setup steps">
            <li aria-current={step === 1 ? "step" : undefined} className={step > 1 ? "done" : "on"}><span>{step > 1 ? <Icon name="check" size={12} strokeWidth={2.6} /> : 1}</span>About you</li>
            <li aria-current={step === 2 ? "step" : undefined} className={step === 2 ? "on" : ""}><span>2</span>Connect agents</li>
          </ol>
        )}
        {onboarded && <span aria-hidden="true" />}
        {onboarded || step === 2
          ? <Link className="btn btn-ghost btn-sm" href="/space">Your space<Icon name="arrowRight" size={15} /></Link>
          : <a className="btn btn-ghost btn-sm" href="/auth/logout" title={email ?? undefined}>Sign out</a>}
      </header>

      <main id="main" className="onb-main">
        {step === 1 ? (
          <form className="card onb-card onb-about" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <span className="eyebrow">Step 1 of 2</span>
            <h1>Tell your agents <em>who you are</em></h1>
            <p className="mut">A few lines so ChatGPT, Claude and the rest don&apos;t start from zero. You can change all of it later.</p>
            <div className="field">
              <label htmlFor="ob-name">Your name</label>
              <input id="ob-name" className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </div>
            <div className="field">
              <label htmlFor="ob-about">A few facts about you <span className="mut" style={{ fontWeight: 400 }}>(optional)</span></label>
              <textarea id="ob-about" className="textarea" rows={3} maxLength={400} value={about} onChange={(e) => setAbout(e.target.value)}
                placeholder="e.g. Product designer in Lisbon, two kids, training for a half marathon. I like short answers." />
            </div>
            <div className="field">
              <span className="label" id="ob-use">Mostly for</span>
              <div className="seg" role="radiogroup" aria-labelledby="ob-use">
                {USES.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={use === v} aria-pressed={use === v} onClick={() => setUse(v)}>{l}</button>)}
              </div>
            </div>
            <div className="field">
              <label htmlFor="ob-topics">What are you working on? <span className="mut" style={{ fontWeight: 400 }}>(optional)</span></label>
              <div className="tags">
                {topics.map((t) => (
                  <span key={t} className="tag">{t}<button type="button" aria-label={`Remove ${t}`} onClick={() => setTopics(topics.filter((x) => x !== t))}><Icon name="x" size={12} strokeWidth={2.4} /></button></span>
                ))}
                <input id="ob-topics" className="tagin" placeholder={topics.length ? "Add another" : "e.g. Kitchen renovation, Job search"} value={draft}
                  onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} onBlur={addTopic} aria-describedby="ob-topics-hint" />
              </div>
              <span className="hint" id="ob-topics-hint">Each becomes a topic your agents keep notes in. Press Enter to add.</span>
            </div>
            {error && <p className="err-text" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy || !name.trim()}>{busy ? <span className="spin" aria-hidden="true" /> : null}Continue<Icon name="arrowRight" size={16} /></button>
          </form>
        ) : (
          <>
            <div className="onb-head">
              {!onboarded && <span className="eyebrow">Step 2 of 2</span>}
              <h1>{onboarded ? <>Connect <em>another</em> agent</> : <>Connect your <em>agents</em></>}</h1>
              <p className="mut">Pick your app and follow the steps. It takes about a minute, and every app you add shares the same memory.</p>
            </div>
            <div className="onb-grid">
              <section className="card onb-card" aria-labelledby="cg-h"><h2 id="cg-h" className="sr">Setup instructions</h2><ConnectGuide activity={activity} /></section>
              <section className="card onb-card" aria-labelledby="lc-h"><h2 id="lc-h">Check that it works</h2><LiveCheck a={activity} initial={state.agents} topic={topics[0] ?? state.topics.find((t) => t !== "Inbox")} /></section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
