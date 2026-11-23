import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { M } from "@/components/Marks";

// The demo story belongs to a fictional person (Maya, building a budgeting app called Penny).
const APPS = [["ChatGPT", "openai"], ["Claude", "claude"], ["Cursor", "cube"], ["Grok", "grok"], ["Claude Code", "claudecode"]] as const;

export function SpaceLink({ signedIn }: { signedIn: boolean }) {
  return (
    <Link className="btn btn-primary btn-lg home-cta" href={signedIn ? "/space" : "/join"}>
      {signedIn ? "Open my space" : "Join with invite code"}
      <Icon name="arrowRight" size={16} />
    </Link>
  );
}

/** Two chats, one memory: ChatGPT hears it, Spaces saves it, Grok remembers it. Loops with CSS only (paused for reduced motion). */
function MemoryDemo() {
  return (
    <div className="hero-demo" aria-label="ChatGPT saves a fact to Maya's space; later Grok uses it." role="img">
      <div className="hero-msg hero-k1">
        <p className="hero-who"><M id="openai" size={14} />ChatGPT · Last week</p>
        <p className="hero-bubble">I&apos;m building Penny, a budgeting app. We launch next week.</p>
      </div>
      <span className="hero-fly" aria-hidden="true" />
      <p className="hero-saved hero-k2"><Icon name="profile" size={14} />Saved to Maya&apos;s space</p>
      <div className="hero-msg hero-msg-2 hero-k3">
        <p className="hero-who"><M id="grok" size={14} />Grok · Now</p>
        <p className="hero-bubble">Write my launch post for Penny.</p>
        <p className="hero-rem hero-k4"><Icon name="check" size={13} />Remembered from Spaces</p>
        <p className="hero-ans hero-k5">Here&apos;s your post for Penny&apos;s March 3 launch.</p>
      </div>
    </div>
  );
}

export function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="home-wrap home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <p className="home-badge">Invite-only beta</p>
        <h1 id="home-title">Say it once.<br /><i>Every AI remembers.</i></h1>
        <p className="home-lede">One shared memory for all your AI agents.</p>
        <div className="home-buttons">
          <SpaceLink signedIn={signedIn} />
        </div>
        <p className="home-small home-works">Works with the apps you already use</p>
        <ul className="home-apps" aria-label="Supported apps">
          {APPS.map(([name, mark]) => <li key={name} title={name}><M id={mark} size={20} /><span className="sr">{name}</span></li>)}
        </ul>
      </div>
      <MemoryDemo />
    </section>
  );
}
