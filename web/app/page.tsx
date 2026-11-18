import Link from "next/link";
import { ConnectPill } from "@/components/Copy";
import { M } from "@/components/Marks";
import { SETUP_PROMPT } from "@/lib/config";

const LINES = [
  { cls: "l1", mark: "claude", color: "#d9673e", size: 12, text: "Deployed to Vercel, Hebrew search passing", who: "Claude", where: "Spaces MVP / log" },
  { cls: "l2", mark: "openai", size: 12, text: "Prefers short answers, Hebrew or English", who: "ChatGPT", where: "Profile · confirmed" },
  { cls: "l3", mark: "grok", size: 11, text: "Shortlisted three PM candidates", who: "Grok", where: "Hiring / log · proposed" },
  { cls: "l4", mark: "cube", color: "#4a5578", size: 12, text: "Updated release checklist for v0.2", who: "Cursor", where: "Skills / release-checklist" },
];
const AGENTS = [
  { cls: "a1", mark: "claude", size: 24, name: "Claude" },
  { cls: "a2", mark: "openai", size: 24, name: "ChatGPT" },
  { cls: "a3", mark: "grok", size: 20, name: "Grok" },
  { cls: "a4", mark: "cube", size: 24, name: "Cursor" },
];

export default function Home() {
  return (
    <div className="landing">
      <div className="page">
        <nav>
          <div className="logo serif"><i />Spaces</div>
          <Link href="/start">Sign in</Link>
        </nav>
        <main>
          <div>
            <h1 className="serif">One <em>space</em> your agents all step into.</h1>
            <p className="sub">Your profile, topics and skills live in one shared Markdown space. ChatGPT, Claude, Grok and Cursor walk in, pick up the context, and leave signed notes behind.</p>
            <div className="ctas">
              <Link className="btn" href="/start">Create your space</Link>
              <ConnectPill text={SETUP_PROMPT} />
            </div>
            <p className="note">Works over MCP · versioned · export as plain Markdown anytime</p>
          </div>
          <div className="stage" role="img" aria-label="Four agents take turns writing signed notes into one shared space">
            <div className="halo" />
            <div className="ring" style={{ width: 600, height: 600 }} />
            <div className="ring" style={{ width: 470, height: 470, borderColor: "#e6dfd2" }} />
            <div className="space">
              <div className="sh"><b className="serif">Michael&apos;s space</b><span>rev 42</span></div>
              <div className="grp">Profile</div>
              <div className="chips"><span className="chip">Michael · Tel Aviv · monday.com</span></div>
              <div className="grp">Topics</div>
              <div className="chips"><span className="chip t">Spaces MVP</span><span className="chip t">Hiring</span><span className="chip t">Marathon</span></div>
              <div className="grp">Skills</div>
              <div className="chips"><span className="chip">weekly-review</span><span className="chip">release-checklist</span></div>
              <div className="feed">
                {LINES.map((l) => (
                  <div key={l.cls} className={`ln ${l.cls}`}>
                    <span className="d"><M id={l.mark} size={l.size} color={l.color} /></span>
                    <span className="x">{l.text}<small><b>{l.who}</b> · {l.where}</small></span>
                  </div>
                ))}
              </div>
            </div>
            {AGENTS.map((a) => (
              <div key={a.cls} className={`ag ${a.cls}`}><M id={a.mark} size={a.size} /><span>{a.name}</span></div>
            ))}
          </div>
        </main>
        <footer className="lfoot"><span>Spaces beta</span><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
      </div>
      {/* #t=<seconds> freezes the animation at a moment (used for screenshots). */}
      <script dangerouslySetInnerHTML={{ __html: "var m=location.hash.match(/t=([\\d.]+)/);if(m){document.documentElement.style.setProperty('--t',m[1]+'s');document.body.classList.add('paused')}" }} />
    </div>
  );
}
