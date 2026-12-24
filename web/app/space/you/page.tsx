import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { profileView, type ProfileFact } from "@/lib/profile-view";
import { shortDate, agoShort } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";
import { YouAdd } from "@/components/space/YouAdd";
import "../you.css";

export const metadata = { title: "You · Spaces" };

const COLOR: Record<string, string> = { claude: "#d97757", "claude-code": "#d97757", chatgpt: "#0f7a62", grok: "#1d2b28", cursor: "#4a5a8a" };

function when(at: string) {
  const days = (Date.now() - new Date(at).getTime()) / 86400e3;
  return days < 7 ? agoShort(at) : shortDate(at);
}

/** Each group shows its newest few; the rest open in place so the page stays short. */
const SHOWN = 4;
const fact = (f: ProfileFact) => <Link key={f.id} href={f.href} className="you-fact">
  {f.text}
  <span className="you-src"><i style={{ background: COLOR[f.kind] ?? "#b5ad9f" }} />{f.at ? `${f.who} · ${when(f.at)}` : f.who}</span>
</Link>;

function Group({ label, facts }: { label: string; facts: ProfileFact[] }) {
  if (!facts.length) return null;
  return <section className="you-sec">
    <h2 className="you-lbl">{label}</h2>
    <div className="you-card">
      {facts.slice(0, SHOWN).map(fact)}
      {facts.length > SHOWN && <details className="you-more">
        <summary>Show all {facts.length}</summary>
        {facts.slice(SHOWN).map(fact)}
      </details>}
    </div>
  </section>;
}

export default async function You() {
  const ctx = await requireCtx();
  const v = await inSpace(ctx, (tx) => profileView(tx));
  const first = v.firstName || ctx.session.name?.trim().split(/\s+/)[0] || ctx.session.email?.split("@")[0] || "You";
  const empty = !v.work.length && !v.know.length;
  return <div className="you-page">
    <header className="you-head">
      <span className="you-avatar" aria-hidden="true">{first[0]?.toUpperCase()}</span>
      <span className="you-who"><h1>{first}</h1><small>Every app reads this first</small></span>
      <Link href="/space/settings" aria-label="Settings" className="you-gear"><Icon name="settings" size={22} /></Link>
    </header>
    {v.fields.length > 0 && <section className="you-sec">
      <h2 className="you-lbl">Basics</h2>
      <div className="you-card">
        {v.fields.map((f) => <Link key={f.label} href={v.href!} className="you-kv"><span>{f.label}</span><span>{f.value}</span></Link>)}
      </div>
    </section>}
    <Group label="How they should work with you" facts={v.work} />
    <Group label="What they know" facts={v.know} />
    {empty && <div className="you-card"><p className="you-empty">Nothing yet. When an app learns something about you, it shows up here.</p></div>}
    <section className="you-sec">
      <YouAdd />
      <p className="you-privacy"><Icon name="lock" size={16} /><span>Tap anything to fix it or forget it. Passwords, health details and account numbers are never saved. <Link href="/settings/storage">Storage &amp; privacy</Link></span></p>
    </section>
  </div>;
}
