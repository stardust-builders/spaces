import Link from "next/link";
import { BrandLogo, SpacesMark, type BrandApp } from "@/components/Brand";
import { access } from "@/lib/access";

const APPS: [string, BrandApp][] = [["ChatGPT", "chatgpt"], ["Claude", "claude"], ["Gemini", "gemini"], ["Grok", "grok-bot"], ["Muse", "muse"]];

function MemoryDemo() {
  return (
    <figure className="lp-demo" aria-label="An example of sharing memory across apps">
      <svg className="lp-waves" aria-hidden="true" viewBox="0 0 1440 400" preserveAspectRatio="none" fill="none" stroke="currentColor">
        {Array.from({ length: 40 }, (_, i) => (
          <path key={i} d={`M-10 ${48 + i * 7} C260 ${-58 + i * 13} 415 ${275 - i * 3} 720 ${191 + i * .46} S1160 ${-30 + i * 13} 1450 ${90 + i * 6}`} />
        ))}
      </svg>
      <div className="lp-example">
        <div><BrandLogo app="chatgpt" size={21} />ChatGPT<span>Yesterday</span></div>
        <p>Remember that Penny, my budgeting app, launches on <strong>March 3</strong>.</p>
      </div>
      <div className="lp-bridge" aria-hidden="true"><SpacesMark /></div>
      <div className="lp-example">
        <div><BrandLogo app="claude" size={21} />Claude<span>Today</span></div>
        <p>When does Penny launch?</p>
        <p>Penny launches on <strong>March 3</strong>.</p>
      </div>
    </figure>
  );
}

export function Hero({ signedIn }: { signedIn: boolean }) {
  const { cta } = access();
  return (
    <div className="lp">
      <header className="lp-head">
        <Link className="lp-logo" href="/"><SpacesMark />Spaces</Link>
        <nav aria-label="Main">
          <Link href="/docs">Docs</Link>
          <Link href="/security">Security</Link>
          {!signedIn && <a href="/auth/login">Sign in</a>}
        </nav>
      </header>
      <main id="main" className="lp-main">
        <h1>One memory for<br /><em>all your AI apps.</em></h1>
        <p className="lp-lede">Connect your apps to Spaces. What you tell one, the others can remember.</p>
        {/* AuthKit redirects off-site. Keep this a plain link to avoid prefetching. */}
        <a className="lp-cta" href={signedIn ? "/space" : cta.href}>
          {signedIn ? "Open my space" : cta.label}
          <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M3 10h14m-6-6 6 6-6 6" />
          </svg>
        </a>
        <MemoryDemo />
        <ul className="lp-apps" aria-label="Supported apps">
          {APPS.map(([name, app]) => <li key={name}>
            <Link href={`/docs#${app === "grok-bot" ? "grok" : app}`}><BrandLogo app={app} size={21} />{name}</Link>
          </li>)}
        </ul>
      </main>
    </div>
  );
}
