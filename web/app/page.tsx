import type { Metadata } from "next";
import Link from "next/link";
import { Hero, SpaceLink } from "@/components/home/Hero";
import { Demo } from "@/components/home/Demo";
import { Benefits, Privacy, Steps } from "@/components/home/Details";
import { getSession } from "@/lib/session";
import "./home.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Spaces · One memory for all your AI apps",
  description: "Tell one AI app something once, and the others remember it. Notes you can see, fix and take with you.",
};

export default async function Landing({ searchParams }: { searchParams: Promise<{ deleted?: string; auth_error?: string }> }) {
  const [session, query] = await Promise.all([getSession().catch(() => null), searchParams]);
  const signedIn = Boolean(session);

  return (
    <div className="home">
      <header className="home-wrap home-nav">
        <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
        <nav aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#privacy">Privacy</a>
          <Link href="/docs">Help</Link>
          {signedIn
            ? <Link className="btn btn-secondary" href="/space">Your space</Link>
            : <a className="btn btn-secondary" href="/auth/login">Sign in</a>}
        </nav>
      </header>
      <main id="main">
        {query.deleted && <p className="home-wrap home-flash" role="status">Your account and everything in it was deleted.</p>}
        {query.auth_error && <p className="home-wrap home-flash home-flash-error" role="alert">Sign-in didn&apos;t complete. Please try again.</p>}
        <Hero signedIn={signedIn} />
        <Demo />
        <Benefits />
        <Steps />
        <Privacy />
        <section className="home-band home-final" aria-labelledby="invite-title">
          <div className="home-wrap">
            <h2 id="invite-title">{signedIn ? "Your space is ready." : "Got an invite?"}</h2>
            {!signedIn && <p className="home-lede">Enter your code and connect your first app in a few minutes.</p>}
            <SpaceLink signedIn={signedIn} />
            {!signedIn && <p className="home-small">No code yet? Ask the friend who told you about Spaces.</p>}
          </div>
        </section>
      </main>
      <footer className="home-band">
        <div className="home-wrap home-footer">
          <p>© 2026 Spaces · made by Michael Imas</p>
          <nav aria-label="Footer">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/docs">Help</Link>
            <a href="mailto:support@stardust.builders">support@stardust.builders</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
