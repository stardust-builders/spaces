import Link from "next/link";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Fictional persona for the hero card (no real people or employers).
const LINES = [
  { cls: "l1", mark: "claude", color: "#c75a33", text: "Chose oak countertops; delivery Jan 12", who: "Claude", where: "Kitchen renovation" },
  { cls: "l2", mark: "openai", text: "Prefers short answers, key point first", who: "ChatGPT", where: "Profile" },
  { cls: "l3", mark: "grok", text: "Shortlisted three design studios in Porto", who: "Grok", where: "Job search", proposed: true },
  { cls: "l4", mark: "cube", color: "#4a5578", text: "Weekly review now ends with top-3 priorities", who: "Cursor", where: "Skills" },
];
const AGENTS = [
  { cls: "a1", mark: "claude", name: "Claude" },
  { cls: "a2", mark: "openai", name: "ChatGPT" },
  { cls: "a3", mark: "grok", name: "Grok", size: 20 },
  { cls: "a4", mark: "cube", name: "Cursor" },
];

export default async function Landing({ searchParams }: { searchParams: Promise<{ deleted?: string; auth_error?: string }> }) {
  const [s, q] = await Promise.all([getSession().catch(() => null), searchParams]);
  return (
    <div className="landing">
      <header className="l-nav">
        <Link className="logo" href="/"><i />Spaces</Link>
        {s ? <Link className="btn btn-secondary" href="/space">Open your space<Icon name="arrowRight" size={16} /></Link>
          : <a className="btn btn-ghost" href="/auth/login">Sign in</a>}
      </header>
      <main id="main" className="l-main">
        <div className="l-copy">
          {q.deleted && <p className="l-flash" role="status">Your account and everything in it was deleted.</p>}
          {q.auth_error && <p className="l-flash bad" role="alert">Sign-in didn&apos;t complete. Please try again.</p>}
          <h1>One <em>space</em> your agents all step into.</h1>
          <p className="l-sub">Your profile, projects and decisions in one shared memory. ChatGPT, Claude, Grok and Cursor pick up the context, and leave signed notes behind for you to review.</p>
          <div className="l-ctas">
            {s ? <>
              <Link className="btn btn-primary btn-lg" href="/space">Open your space<Icon name="arrowRight" size={16} /></Link>
              <Link className="btn btn-secondary btn-lg" href="/start">Connect another agent</Link>
            </> : <>
              <a className="btn btn-primary btn-lg" href="/auth/login?signup=1">Get started<Icon name="arrowRight" size={16} /></a>
              <a className="btn btn-secondary btn-lg" href="/auth/login">Sign in</a>
            </>}
          </div>
          <ul className="l-points">
            <li><Icon name="link" size={16} />Connect once per app over MCP</li>
            <li><Icon name="check" size={16} />Guesses wait for your OK</li>
            <li><Icon name="download" size={16} />Versioned, export as Markdown</li>
          </ul>
        </div>
        <div className="stage" role="img" aria-label="Four agents take turns writing signed notes into one shared space">
          <div className="halo" />
          <div className="ring r1" />
          <div className="ring r2" />
          <div className="space">
            <div className="sh"><b>Maya&apos;s space</b><span>v42</span></div>
            <div className="grp">Profile</div>
            <div className="chips"><span className="chip">Maya · Porto · product designer</span></div>
            <div className="grp">Topics</div>
            <div className="chips"><span className="chip t">Kitchen renovation</span><span className="chip t">Job search</span><span className="chip t">Half marathon</span></div>
            <div className="feed-mock">
              {LINES.map((l) => (
                <div key={l.cls} className={`ln ${l.cls}`}>
                  <span className="d" style={l.color ? { color: l.color } : undefined}><M id={l.mark} size={12} /></span>
                  <span className="x">{l.text}<small><b>{l.who}</b> · {l.where}{l.proposed ? " · needs review" : ""}</small></span>
                </div>
              ))}
            </div>
          </div>
          {AGENTS.map((a) => <div key={a.cls} className={`ag ${a.cls}`}><M id={a.mark} size={a.size ?? 22} /><span>{a.name}</span></div>)}
        </div>
      </main>
      <footer className="l-foot"><span>Spaces beta</span><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
      {/* #t=<seconds> freezes the animation at a moment (used for screenshots). */}
      <script dangerouslySetInnerHTML={{ __html: "var m=location.hash.match(/t=([\\d.]+)/);if(m){document.documentElement.style.setProperty('--t',m[1]+'s');document.body.classList.add('paused')}" }} />
    </div>
  );
}
