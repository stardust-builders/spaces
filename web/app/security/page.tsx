import Link from "next/link";
import { SpacesMark } from "@/components/Brand";
import { releaseUrl } from "@/lib/release";
import "./security.css";

export const dynamic = "force-static";
export const metadata = {
  title: "Privacy & security · Spaces",
  description: "Your notes are shared only with the AI apps you choose.",
  alternates: { canonical: "/security" },
};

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
        <rect x="130" y="80" width="90" height="40" rx="14" className="sec-dia-notes" />
        <g transform="translate(144 92)" className="sec-dia-lock"><rect x="1" y="7" width="13" height="9.5" rx="2.5" /><path d="M4 7V5a3.5 3.5 0 0 1 7 0v2" /></g>
        <text x="191" y="104.5" className="sec-dia-notes-t">Notes</text>
      </svg>
    </div>
  );
}

const PROMISES: [string, React.ReactNode][] = [
  ["Hidden from our team", "Any access is logged in your Activity."],
  ["Never for training", "Not sold, not used to train models."],
  ["Encrypted", "In transit and at rest."],
  ["No provider retention", "Our AI providers don’t keep your notes."],
  ["Always yours", <><Link href="/space/settings/export">Export</Link> or <Link href="/space/settings/account">delete your account</Link> at any time.</>],
  ["Open source", <>Read <a href={releaseUrl()} target="_blank" rel="noopener noreferrer">the exact code that runs Spaces</a>.</>],
];

const COMPARE: [string, string, string][] = [
  ["Your notes", "Stored by Spaces, encrypted at rest", "Stored only in your database"],
  ["While an app uses them", "Read in memory to answer", "Read in memory, then discarded"],
  ["What Spaces keeps", "Your account and your notes", "Your account, apps and an encrypted URL"],
  ["Backups and deletion", "Handled by Spaces", "Yours, with your provider’s backups"],
  ["If storage is unavailable", "Spaces keeps it running", "Your space pauses. Nothing is lost."],
];

/** Spaces Hosted vs Zero Data Retention, written as outcomes, trade-off included. */
function Storage() {
  return (
    <section id="storage" className="sec-cmp" aria-labelledby="sec-cmp-t">
      <h2 id="sec-cmp-t">Where your notes live</h2>
      <p>Every app works the same. Switch at any time.</p>
      <div className="sec-cmp-grid" role="table" aria-label="Spaces Hosted compared with Zero Data Retention">
        <div className="sec-cmp-row sec-cmp-head" role="row">
          <span className="sec-cmp-k" role="columnheader"><span className="sr">Compare</span></span>
          <b role="columnheader">Spaces Hosted</b>
          <b role="columnheader">Zero Data Retention</b>
        </div>
        {COMPARE.map(([k, a, b]) => (
          <div className="sec-cmp-row" role="row" key={k}>
            <span className="sec-cmp-k" role="rowheader">{k}</span>
            <span role="cell">{a}</span>
            <span role="cell">{b}</span>
          </div>
        ))}
      </div>
      <a className="btn btn-primary btn-lg btn-block" href="/start?storage=byo">Start with your own database</a>
      <p className="sec-member">Already a member? Open <a href="/settings/storage">Storage &amp; privacy</a>.</p>
    </section>
  );
}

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

        <dl className="sec-list">{PROMISES.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>

        <Storage />

        <section className="sec-me">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/founder.jpg" alt="" width={64} height={64} />
          <p>Michael Imas, builder of Spaces</p>
          <a href="mailto:support@stardust.builders">Email me your questions</a>
          <Link href="/privacy">Privacy policy</Link>
        </section>
      </main>
    </div>
  );
}
