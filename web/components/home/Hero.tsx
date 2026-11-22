import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

// The sample notes belong to a fictional person.
const LINES = [
  { text: "Chose oak countertops; delivery Jan 12", who: "Claude", where: "Kitchen renovation" },
  { text: "Prefers short answers, key point first", who: "ChatGPT", where: "Profile" },
  { text: "Shortlisted three design studios in Porto", who: "Grok", where: "Job search" },
  { text: "Weekly review now ends with top-3 priorities", who: "Cursor", where: "Skills" },
];

export function SpaceLink({ signedIn }: { signedIn: boolean }) {
  return (
    <Link className="btn btn-primary btn-lg" href={signedIn ? "/space" : "/join"}>
      {signedIn ? "Open my space" : "I have an invite code"}
      <Icon name="arrowRight" size={16} />
    </Link>
  );
}

export function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="home-wrap home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <p className="home-eyebrow">Invite-only beta</p>
        <h1 id="home-title">One memory for all your AI apps.</h1>
        <p className="home-lede">Tell ChatGPT something once, and Claude already knows it tomorrow. Spaces keeps what your AI apps learn about you in one calm place you can read, fix, and take with you.</p>
        <div className="home-buttons">
          <SpaceLink signedIn={signedIn} />
          <a className="btn btn-secondary btn-lg" href="#how-demo">See how it works</a>
        </div>
        <p className="home-small">Free during the beta. Works with Claude, ChatGPT, Cursor, Grok and more.</p>
      </div>
      <div className="home-sample">
        <div className="home-sample-header">
          <span className="home-sample-mark"><Icon name="file" size={18} /></span>
          <h2>Maya&apos;s space</h2>
        </div>
        <ul role="list">
          {LINES.map(({ text, who, where }) => (
            <li key={who}>
              <div><p>{text}</p><small>{where}</small></div>
              <span className="home-tag">{who}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
