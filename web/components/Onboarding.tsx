"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "./ui/Icon";
import { ConnectGuide } from "./start/ConnectGuide";
import LiveCheck, { useActivity } from "./LiveCheck";
import type { SpaceState } from "@/lib/spaces";

export default function Onboarding({ state, onboarded, defaultName, email }: { state: SpaceState; onboarded: boolean; defaultName: string; email: string | null }) {
  const [step, setStep] = useState<1 | 2>(onboarded ? 2 : 1);
  const [name, setName] = useState(defaultName);
  const [about, setAbout] = useState(state.about.aboutLine ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const activity = useActivity(step === 2);

  async function save() {
    setBusy(true);
    setError("");
    const first = name.trim().split(/\s+/)[0];
    const response = await fetch("/api/onboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        spaceName: first ? `${first}'s space` : "My space",
        name: name.trim(),
        about,
        use: state.about.use ?? "both",
        topics: [],
        agents: [],
      }),
    }).catch(() => null);
    setBusy(false);
    if (response?.ok) {
      setStep(2);
      window.scrollTo({ top: 0 });
    } else {
      setError(response?.status === 401 ? "Your session expired. Sign in again." : "Couldn't save. Check your connection and try again.");
    }
  }

  return (
    <div className="onb">
      <header className="onb-nav">
        <Link className="logo" href={step === 2 ? "/space" : "/"}><i />Spaces</Link>
        {step === 1 && <a className="btn btn-ghost" href="/auth/logout" title={email ?? undefined}>Sign out</a>}
      </header>

      <main id="main" className="onb-main">
        {step === 1 ? (
          <form className="onb-about" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            <h1>About you</h1>
            <div className="field">
              <label htmlFor="ob-name">Name</label>
              <input id="ob-name" className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </div>
            <div className="field">
              <label htmlFor="ob-about">A few facts about you <span className="mut">(optional)</span></label>
              <textarea id="ob-about" className="textarea" rows={3} maxLength={400} value={about} onChange={(e) => setAbout(e.target.value)} />
            </div>
            {error && <p className="err-text" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg" disabled={busy || !name.trim()}>
              {busy && <span className="spin" aria-hidden="true" />}Continue<Icon name="arrowRight" size={16} />
            </button>
          </form>
        ) : (
          <>
            <div className="onb-head">
              <h1>Connect an agent</h1>
              <p className="mut">Choose your app to set up Spaces.</p>
            </div>
            <ConnectGuide activity={activity} />
            <LiveCheck />
          </>
        )}
      </main>
    </div>
  );
}
