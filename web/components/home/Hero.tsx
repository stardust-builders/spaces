import Link from "next/link";
import { BrandLogo, SpacesMark, type BrandApp } from "@/components/Brand";

// Mockup D0/M0. The tiles list the apps Spaces actually connects to.
const APPS: [string, BrandApp][] = [["ChatGPT", "chatgpt"], ["Claude", "claude"], ["Grok", "grok-bot"], ["Cursor", "cursor"]];

/** Two chats, one memory: ChatGPT hears it, Spaces saves it, Grok remembers it. Loops with CSS only (still for reduced motion). */
function MemoryDemo() {
  return (
    <div className="lp-demo" role="img" aria-label="ChatGPT saves a fact to Michael's space; later Grok uses it.">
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
  );
}

export function Hero({ signedIn }: { signedIn: boolean }) {
  const cta = <Link className="lp-cta" href={signedIn ? "/space" : "/join"}>{signedIn ? "Open my space" : "Join with invite code"} <span aria-hidden="true">→</span></Link>;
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
          <div className="lp-badge"><span aria-hidden="true" />Invite-only beta</div>
          <h1>Say it once.<br /><i>Every AI remembers.</i></h1>
          <p className="lp-lede">One shared memory for all your AI agents.</p>
          <div className="lp-cta-d">{cta}</div>
          <div className="lp-apps-d">{apps}</div>
        </div>
        <MemoryDemo />
        <div className="lp-cta-m">{cta}</div>
        <div className="lp-apps-m">{apps}</div>
      </main>
    </div>
  );
}
