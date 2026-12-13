import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { access } from "@/lib/access";

const BENEFITS = [
  { icon: "agents", title: "Works across apps.", text: "Claude, ChatGPT, Grok and others read and write the same notes. Switch apps without starting over." },
  { icon: "file", title: "You can see it.", text: "Every note is in plain words, with which app saved it and when. No guessing what your AI ‘knows’." },
  { icon: "edit", title: "You're in charge.", text: "Fix a note, delete it, or undo a change. The next app sees your edit right away." },
  { icon: "download", title: "Yours to keep.", text: "Download everything as simple text files whenever you like. Leaving is as easy as joining." },
] as const;

const COMPARISON = [
  ["Stays inside that app", "Shared by all the apps you connect"],
  ["Hard to see in full", "Every note visible, in plain words"],
  ["You can't tell where a memory came from", "Shows which app saved each note, with history"],
  ["Leaves with the app", "Download it anytime"],
];

const STEPS = [
  { title: "Join with your invite code.", text: "Sign in with Google or an email and password. Your code works once and is just for you." },
  { title: "Connect your AI apps.", text: "Add Spaces to Claude, ChatGPT, Grok and more. We walk you through it, one app at a time." },
  { title: "Talk as usual.", text: "Your apps save what matters and check Spaces when it helps. Open Spaces anytime to read and tidy your notes." },
];

const AGREEMENTS = [
  "Only you, and the apps you choose to connect, can read your space.",
  "We never sell your notes, show you ads, or use your notes to train AI.",
  "Delete any note, or your whole account, whenever you want.",
  "Connections are encrypted, and your notes are stored encrypted at rest.",
  "Spaces is for everyday context. Please don't save passwords, ID numbers, bank details or medical information.",
];

export function Benefits() {
  return (
    <section className="home-band" aria-labelledby="why-title">
      <div className="home-wrap">
        <h2 id="why-title">Why not just use the memory inside each app?</h2>
        <p className="home-lede">Built-in memory is a good start. But each app keeps its own copy, and it&apos;s hard to see what&apos;s in there. Spaces is one memory you own.</p>
        <ul className="home-benefits" role="list">
          {BENEFITS.map(({ icon, title, text }) => (
            <li key={title}>
              <span className="home-detail-icon"><Icon name={icon} size={19} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
        <div className="home-comparison">
          <table aria-label="Comparing built-in memory and Spaces">
            <thead><tr><th scope="col">Memory inside one app</th><th scope="col">Spaces</th></tr></thead>
            <tbody>{COMPARISON.map(([inside, spaces]) => <tr key={inside}><td>{inside}</td><td>{spaces}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function Steps() {
  return (
    <section id="how" className="home-band" aria-labelledby="how-title">
      <div className="home-wrap">
        <h2 id="how-title">Set up in about three minutes.</h2>
        <ol className="home-steps" role="list">
          {STEPS.map(({ title, text }, i) => (
            <li key={title}><span aria-hidden="true">{i + 1}</span><h3>{title}</h3><p>{text}</p></li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Privacy() {
  return (
    <section id="privacy" className="home-band" aria-labelledby="privacy-title">
      <div className="home-wrap home-privacy">
        <div>
          <h2 id="privacy-title">Private by default.</h2>
          <p className="home-lede">Spaces is {access().about}, run by Michael Imas. Here&apos;s the short version of our <Link href="/privacy">privacy policy</Link>.</p>
        </div>
        <ul role="list">
          {AGREEMENTS.map((text) => <li key={text}><Icon name="check" size={18} /><span>{text}</span></li>)}
        </ul>
      </div>
    </section>
  );
}
