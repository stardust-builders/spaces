"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { SpacesMark } from "@/components/Brand";
import { Icon } from "@/components/ui/Icon";
import { AppMark } from "./steps";

const BEATS = ["Open each app once.", "Come back. We tick it off.", "Then they all share one memory."];

/**
 * Shown once, before the first app: setup means hopping between Spaces and each app, one time. Three beats on a loop:
 * a tap goes from Spaces to the first app, comes back and ticks it, then a note travels from one app through Spaces to
 * another. Reduced motion shows the last beat, still.
 */
export function SetupIntro({ apps, onStart }: { apps: readonly ConnectApp[]; onStart: () => void }) {
  const shown = [...apps, "claude", "chatgpt", "grok"].filter((app, i, all) => all.indexOf(app) === i).slice(0, 3) as ConnectApp[];
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setBeat(2); return; }
    const timer = setInterval(() => setBeat((b) => (b + 1) % BEATS.length), 3000);
    return () => clearInterval(timer);
  }, []);
  const first = apps[0];

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      <button type="button" className="wizard-skip-link setup-text-btn" onClick={onStart}>Skip</button>
    </header>
    <main className="invite-card wizard-card setup-intro" id="main">
      <h1>Set up once.<br />Then it just works.</h1>
      <div className={`setup-stage beat-${beat}`} aria-hidden="true">
        <svg className="setup-wires" viewBox="0 0 320 260" preserveAspectRatio="none">
          <path className="w0" d="M78 66 L140 118" /><path className="w1" d="M242 66 L180 118" /><path className="w2" d="M160 160 L160 194" />
        </svg>
        {shown.map((app, i) => <span key={app} className={`setup-app a${i}`}><AppMark app={app} size={28} /><i><Icon name="check" size={12} /></i></span>)}
        <span className="setup-hub"><SpacesMark size={24} /></span>
        <span className="setup-note n0" /><span className="setup-note n1" />
        <span className="setup-tap" />
      </div>
      <p className="setup-caption" aria-live="polite">{BEATS[beat]}</p>
      <div className="setup-beats" aria-hidden="true">{BEATS.map((_, i) => <span key={i} className={i === beat ? "on" : undefined} />)}</div>
      <p className="setup-time">About 2 minutes per app.</p>
      <div className="wizard-actions wizard-continue">
        <button className="btn btn-primary btn-lg" type="button" onClick={onStart}>{first ? `Start with ${APP_NAMES[first]}` : "Start"}</button>
      </div>
    </main>
  </div>;
}
