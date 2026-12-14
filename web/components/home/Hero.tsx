import Link from "next/link";
import { BrandLogo, SpacesMark, type BrandApp } from "@/components/Brand";
import { DemoFit } from "./DemoFit";
import { access } from "@/lib/access";

// Mockup D0/M0.
const APPS: [string, BrandApp][] = [["ChatGPT", "chatgpt"], ["Claude", "claude"], ["Gemini", "gemini"], ["Grok", "grok-bot"]];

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
  // Trust note under the sign-up button (mockup "Sign-up screen", 14 Dec 2026): sign-up itself is hosted by AuthKit.
  const trust = signedIn ? null : <div className="lp-trust">
    <span className="lp-trust-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg></span>
    <div>
      <b>Private by default</b>
      <p>Your notes are never sold or used to train AI.</p>
      <Link className="lp-trust-more" href="/security">Privacy &amp; security <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></Link>
    </div>
  </div>;
  const apps = <div className="lp-apps">
    <div className="lp-works">Works with the apps you already use</div>
    <ul aria-label="Supported apps">
      {APPS.map(([name, app]) => <li key={name} title={name}><BrandLogo app={app} size={22} /><span className="sr">{name}</span></li>)}
    </ul>
  </div>;
  return (
    <div className="lp">
      <header className="lp-head">
        <Link className="lp-logo" href="/"><SpacesMark size={24} /><span>Spaces</span></Link>
        {signedIn ? <Link className="lp-signin" href="/space">Your space</Link> : <a className="lp-signin" href="/auth/login">Sign in</a>}
      </header>
      <main id="main" className="lp-main">
        <div className="lp-copy">
          <div className="lp-badge"><span aria-hidden="true" />{access().badge}</div>
          <h1>Say it once.<br /><i>Every AI remembers.</i></h1>
          <p className="lp-lede">One shared memory for all your AI agents.</p>
          <div className="lp-cta-d">{cta}{trust}</div>
          <div className="lp-apps-d">{apps}</div>
        </div>
        <MemoryDemo />
        <div className="lp-cta-m">{cta}{trust}</div>
        <div className="lp-apps-m">{apps}</div>
      </main>
    </div>
  );
}
