"use client";

import Link from "next/link";
import { SignedInAccount } from "@/components/invites/SignedInAccount";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { SpacesMark } from "@/components/Brand";
import { Icon } from "@/components/ui/Icon";
import { AppMark } from "./steps";

const BEATS = ["Open each app once.", "Come back. We tick it off.", "Then they all share one memory."];

// Each note follows the same curve as its wire, in the diagram's 340 × 260 coordinate system.
const WIRES = [
  "M60 56 V94 C60 147 128 118 128 180 V202",
  "M170 56 V202",
  "M280 56 V94 C280 147 212 118 212 180 V202",
];

export function SetupIntro({ apps, onStart, email }: { apps: readonly ConnectApp[]; onStart: () => void; email?: string | null }) {
  const shown = [...apps, "chatgpt", "claude", "grok"].filter((app, i, all) => all.indexOf(app) === i).slice(0, 3) as ConnectApp[];
  const first = apps[0];

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      <button type="button" className="wizard-skip-link setup-text-btn" onClick={onStart}>Skip</button>
    </header>
    <SignedInAccount email={email} />
    <main className="invite-card wizard-card setup-intro" id="main">
      <h1>Set up once.<br />Then it just works.</h1>
      <div className="setup-stage" aria-hidden="true">
        <div className="setup-diagram">
          <svg className="setup-wires" viewBox="0 0 340 260" fill="none">
            {WIRES.map((wire, i) => <g key={wire} className={`a${i}`}>
              <path className="setup-guide" d={wire} />
              <path className="setup-link" d={wire} pathLength="1" />
              <g className="setup-note" style={{ offsetPath: `path("${wire}")` }}>
                <rect x="-13" y="-10" width="26" height="20" rx="5" />
                <path d="M-7 -3 H7 M-7 3 H2" />
              </g>
            </g>)}
          </svg>
          {shown.map((app, i) => <span key={app} className={`setup-app a${i}`}>
            <AppMark app={app} size={30} /><i><Icon name="check" size={15} /></i>
          </span>)}
          <span className="setup-hub"><SpacesMark size={24} />Spaces</span>
          <span className="setup-tap">
            <svg width="30" height="34" viewBox="0 0 30 34">
              <path d="M3 3 Q2 1 5 2 L26 17 Q28 19 25 19 L17 20 L12 29 Q10 32 9 28 Z"
                fill="var(--ink)" stroke="var(--white)" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
      <p className="setup-caption">
        <span className="setup-summary">{BEATS.join(" ")}</span>
        {BEATS.map((beat) => <span key={beat} aria-hidden="true">{beat}</span>)}
      </p>
      <div className="setup-beats" aria-hidden="true">{BEATS.map((beat) => <span key={beat} />)}</div>
      <p className="setup-time">About 2 minutes per app.</p>
      <div className="wizard-actions wizard-continue">
        <button className="btn btn-primary btn-lg" type="button" onClick={onStart}>{first ? `Start with ${APP_NAMES[first]}` : "Start"}</button>
      </div>
    </main>
  </div>;
}
