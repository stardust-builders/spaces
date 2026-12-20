import Link from "next/link";
import { SpacesMark } from "@/components/Brand";
import { REPO_URL, RELEASE, releaseDate, releaseUrl } from "@/lib/release";
import "./security.css";

export const dynamic = "force-static";
export const metadata = {
  title: "Privacy & security · Spaces",
  description: "Your notes are shared only with the AI apps you choose.",
  alternates: { canonical: "/security" },
};

const REPO = REPO_URL.replace("https://github.com/", "");

const Chevron = () => <svg className="sec-chev" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;
const Cross = ({ x, y }: { x: number; y: number }) => (
  <><circle cx={x} cy={y} r="8" className="sec-x-ring" /><path d={`M${x - 3.5} ${y - 3.5}l7 7m0-7l-7 7`} className="sec-x" /></>
);

/** Your notes in the middle, linked only to your AI apps; our team is cut off. */
function Diagram() {
  return (
    <div className="sec-dia" aria-hidden="true">
      <svg viewBox="0 0 350 200">
        <g className="sec-dia-links"><path d="M175 100 C 130 100, 90 70, 62 52" /><path d="M175 100 L175 44" /><path d="M175 100 C 220 100, 260 70, 288 52" /></g>
        <path d="M175 112 L175 150" className="sec-dia-cut" />
        <Cross x={175} y={146} />
        <g className="sec-dia-apps">
          <rect x="24" y="30" width="76" height="30" rx="15" /><text x="62" y="49.5">Claude</text>
          <rect x="137" y="22" width="76" height="30" rx="15" /><text x="175" y="41.5">ChatGPT</text>
          <rect x="250" y="30" width="76" height="30" rx="15" /><text x="288" y="49.5">Cursor</text>
        </g>
        <rect x="122" y="160" width="106" height="28" rx="14" className="sec-dia-team" /><text x="175" y="178.5" className="sec-dia-team-t">Spaces team</text>
        <rect x="135" y="80" width="80" height="40" rx="14" className="sec-dia-notes" />
        <g transform="translate(147 92)" className="sec-dia-lock"><rect x="1" y="7" width="13" height="9.5" rx="2.5" /><path d="M4 7V5a3.5 3.5 0 0 1 7 0v2" /></g>
        <text x="191" y="104.5" className="sec-dia-notes-t">Notes</text>
      </svg>
    </div>
  );
}

const ACTIVITY = [
  { mark: "C", color: "#c46f4c", text: "Claude read 3 notes", when: "2m" },
  { mark: "G", color: "#3d3a34", text: "ChatGPT saved a note", when: "1h" },
  { mark: "Cu", color: "#5b6bb0", text: "Cursor read 1 note", when: "Yesterday" },
];

const GitHub = () => (
  <svg className="sec-gh" width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
);

export default function Security() {
  return (
    <div className="sec">
      <header className="sec-head"><Link className="sec-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link></header>
      <main id="main" className="sec-main">
        <section className="sec-hero">
          <h1>Your notes,<br />kept private.</h1>
          <p className="sec-sub">Shared only with the AI apps you choose.</p>
          <Diagram />
        </section>

        <h2 className="sec-label">Three promises</h2>

        <section className="sec-card">
          <h3>Hidden from our team</h3>
          <p>Any access is logged in your Activity.</p>
          <div className="sec-vis sec-log" aria-hidden="true">
            <div className="sec-log-h">Activity</div>
            {ACTIVITY.map((a) => (
              <div key={a.mark}><span className="sec-av" style={{ background: a.color }}>{a.mark}</span>{a.text}<span className="sec-when">{a.when}</span></div>
            ))}
          </div>
        </section>

        <section className="sec-card">
          <h3>Never for training</h3>
          <p>Not sold, not used to train models.</p>
          <div className="sec-vis sec-nt" aria-hidden="true">
            <span className="sec-pill"><svg className="sec-i" width="14" height="14" viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5" /></svg>Your notes</span>
            <svg width="64" height="20" viewBox="0 0 64 20"><path d="M2 10h18M44 10h18" className="sec-dia-cut" /><Cross x={32} y={10} /></svg>
            <span className="sec-pill sec-pill-off">Model training</span>
          </div>
        </section>

        <section className="sec-card">
          <h3>Always yours</h3>
          <p>Export or delete at any time.</p>
          <div className="sec-vis sec-btns">
            <Link className="sec-btn sec-btn-p" href="/space/settings/export"><svg className="sec-i" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" /></svg>Export</Link>
            <Link className="sec-btn sec-btn-s" href="/space/settings/account">Delete account</Link>
          </div>
        </section>

        <h2 className="sec-label">Transparent</h2>
        <section className="sec-open">
          <h3>Built in the open</h3>
          <p>Read the exact code that runs Spaces.</p>
          <a className="sec-repo" href={releaseUrl()} target="_blank" rel="noopener noreferrer">
            <span className="sec-repo-r"><svg className="sec-i" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6l-6 6 6 6M16 6l6 6-6 6" /></svg>{REPO}</span>
            <span className="sec-repo-v"><span className="sec-live">v{RELEASE.version} live</span><span>Released {releaseDate()}</span></span>
          </a>
          <div className="sec-facts">
            <div><svg className="sec-i" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.5" /><path d="M8 10V7.5a4 4 0 0 1 8 0V10" /></svg><b>Encrypted</b><span>In transit and at rest</span></div>
            <div><svg className="sec-i" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12h7" /></svg><b>Zero retention</b><span>At our AI providers</span></div>
          </div>
          <a className="sec-gh-link" href={REPO_URL} target="_blank" rel="noopener noreferrer"><span><GitHub />View on GitHub</span><Chevron /></a>
        </section>

        <section className="sec-me">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/founder.jpg" alt="" width={64} height={64} />
          <p className="sec-me-n">Michael Imas <span>· builder</span></p>
          <a className="sec-me-e" href="mailto:support@stardust.builders">Questions? Email me</a>
        </section>
        <p className="sec-fine"><Link href="/privacy">Privacy policy</Link></p>
      </main>
    </div>
  );
}
