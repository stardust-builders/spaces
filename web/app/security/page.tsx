import Link from "next/link";
import { SpacesMark } from "@/components/Brand";
import { REPO_URL, RELEASE, releaseDate, releaseUrl } from "@/lib/release";
import "./security.css";

export const dynamic = "force-static";
export const metadata = {
  title: "Privacy & security · Spaces",
  description: "Only the AI apps you connect can access your notes.",
  alternates: { canonical: "/security" },
};

const Chevron = () => <svg className="sec-chev" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;

const PROMISES = [
  { title: "No staff access", text: "Our team doesn’t open your notes. Any access would appear in your Activity.",
    icon: <><path d="M3 12s3.3-6 9-6c1.6 0 3 .5 4.2 1.1M21 12s-3.3 6-9 6c-1.6 0-3-.5-4.2-1.1" /><path d="M4 4l16 16" /></> },
  { title: "Never used for training", text: "Your notes are never sold or used to train AI models.",
    icon: <><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></> },
  { title: "You’re in control", text: "Export or delete everything at any time.",
    icon: <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" /> },
];

export default function Security() {
  return (
    <div className="sec">
      <header className="sec-head"><Link className="sec-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link></header>
      <main id="main" className="sec-main">
        <div className="sec-badge" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.4-7.5 9.5-4.3-1.1-7.5-4.9-7.5-9.5V6z" /><path d="M8.8 12.2l2.2 2.2 4.4-4.6" /></svg>
        </div>
        <h1>Your notes<br />stay private.</h1>
        <p className="sec-sub">Only the AI apps you connect can access them.</p>

        <ul className="sec-card sec-list">
          {PROMISES.map((p) => (
            <li key={p.title}>
              <span className="sec-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24">{p.icon}</svg></span>
              <div><h2>{p.title}</h2><p>{p.text}</p></div>
            </li>
          ))}
        </ul>

        <h2 className="sec-label">Open and verifiable</h2>
        <div className="sec-card sec-links">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer"><span className="sec-t">Open source<small>Review the code on GitHub</small></span><Chevron /></a>
          <a href={releaseUrl()} target="_blank" rel="noopener noreferrer"><span className="sec-t">Current release<small>{releaseDate()}</small></span><span className="sec-pill">v{RELEASE.version}</span><Chevron /></a>
        </div>

        <a className="sec-card sec-me" href="mailto:support@stardust.builders">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/founder.jpg" alt="" width={48} height={48} />
          <span><b>Michael Imas, founder</b>Questions about your data? Email me directly.</span>
        </a>

        <p className="sec-fine">Encrypted in transit and at rest. Our AI providers retain no data.<br /><Link href="/privacy">Privacy policy</Link></p>
      </main>
    </div>
  );
}
