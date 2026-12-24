import Link from "next/link";
import { BrandLogo, SpacesMark, type BrandApp } from "@/components/Brand";
import { DemoFit } from "./DemoFit";
import { access } from "@/lib/access";
import { REPO_URL } from "@/lib/release";

// Mockup D0/M0.
const APPS: [string, BrandApp][] = [["ChatGPT", "chatgpt"], ["Claude", "claude"], ["Gemini", "gemini"], ["Grok Bot", "grok-bot"], ["Muse", "muse"]];

/** Two chats, one memory: ChatGPT hears it, Spaces saves it, Grok remembers it. Loops with CSS only (still for reduced motion). */
function MemoryDemo() {
  return (
    <DemoFit>
      <div className="lp-demo-in">
      <div className="lp-card lp-k1">
        <div className="lp-who"><BrandLogo app="chatgpt" size={14} />ChatGPT · Last week</div>
        <div className="lp-bubble lp-bubble-max">I&apos;m building Penny, a budgeting app. We launch next week.</div>
      </div>
      <span className="lp-fly" aria-hidden="true" />
      <div className="lp-saved lp-k2"><span className="lp-person" aria-hidden="true"><i /><b /></span>Saved to Michael&apos;s space</div>
      <div className="lp-card lp-card-2 lp-k3">
        <div className="lp-who"><BrandLogo app="grok-bot" size={14} />Grok Bot · Now</div>
        <div className="lp-bubble">Write my launch post for Penny.</div>
        <div className="lp-rem lp-k4">✓ Remembered from <span className="lp-d">ChatGPT</span><span className="lp-m">Spaces</span></div>
        <div className="lp-ans lp-k5">Here&apos;s your post for Penny&apos;s March 3 launch.</div>
      </div>
      </div>
    </DemoFit>
  );
}

export function Hero({ signedIn }: { signedIn: boolean }) {
  // Sign-up leaves the site (AuthKit), so it's a plain link: a Next <Link> would prefetch it and hit a CORS error.
  const cta = signedIn
    ? <Link className="lp-cta" href="/space">Open my space <span aria-hidden="true">→</span></Link>
    : <a className="lp-cta" href={access().cta.href}>{access().cta.label} <span aria-hidden="true">→</span></a>;
  const proofLinks = signedIn ? null : (
    <div className="lp-proof-links">
      <Link className="lp-trust" href="/security">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </svg>
        <span>Your notes stay private.</span>
      </Link>
      <Link className="lp-trust" href="/security#storage">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <ellipse cx="12" cy="6" rx="7" ry="2.8" />
          <path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" />
        </svg>
        <span>Bring your own database</span>
      </Link>
      <Link className="lp-trust" href="/labs">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 3h6M10 3v7l-5 8a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8V3M8 15h8" />
        </svg>
        <span>Benchmarks</span>
      </Link>
    </div>
  );
  const apps = <div className="lp-apps">
    <div className="lp-works">Works with the apps you already use</div>
    <ul aria-label="Supported apps">
      {APPS.map(([name, app]) => <li key={name} title={name}>
        <BrandLogo app={app} size={22} /><span className="sr">{name}</span>
      </li>)}
    </ul>
  </div>;
  return (
    <div className="lp">
      <header className="lp-head">
        <Link className="lp-logo" href="/"><SpacesMark size={24} /><span>Spaces</span></Link>
        <nav className="lp-nav" aria-label="Main">
          <a className="lp-gh" href={REPO_URL} aria-label="Spaces on GitHub">
            <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
          </a>
          {!signedIn && <a className="lp-signin" href="/auth/login">Sign in</a>}
        </nav>
      </header>
      <main id="main" className="lp-main">
        <div className="lp-copy">
          <div className="lp-badge"><span aria-hidden="true" />{access().badge}</div>
          <h1>Say it once.<br /><i>Every AI remembers.</i></h1>
          <p className="lp-lede">One shared memory for all your AI agents.</p>
          <div className="lp-cta-d">{cta}{proofLinks}</div>
          <div className="lp-apps-d">{apps}</div>
        </div>
        <MemoryDemo />
        <div className="lp-cta-m">{cta}{proofLinks}</div>
        <div className="lp-apps-m">{apps}</div>
      </main>
      <footer className="lp-foot">
        <Link href="/docs">Docs</Link>
        <Link href="/security">Security</Link>
        <Link href="/labs">Benchmarks</Link>
      </footer>
    </div>
  );
}
