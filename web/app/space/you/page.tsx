import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { profileView, type ProfileFact } from "@/lib/profile-view";
import { Chevron, Icon, SavedBy, ShowMore } from "@/components/ui";
import { YouAdd } from "@/components/space/YouAdd";
import "../you.css";

export const metadata = { title: "You · Spaces" };

/** Each group shows its newest few; the rest open in place so the page stays short. */
const SHOWN = 3;
const fact = (f: ProfileFact) => <Link key={f.id} href={f.href} className="you-fact">
  <span className="grow">{f.text}<SavedBy who={{ kind: f.kind, name: f.who }} at={f.at} /></span><Chevron />
</Link>;

function Group({ label, facts }: { label: string; facts: ProfileFact[] }) {
  if (!facts.length) return null;
  return <section className="you-sec">
    <h2 className="group-label">{label}</h2>
    <div className="list-card">
      {facts.slice(0, SHOWN).map(fact)}
      {facts.length > SHOWN && <ShowMore>{facts.slice(SHOWN).map(fact)}</ShowMore>}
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
      <h1>{first}</h1>
      <Link href="/space/settings" aria-label="Settings" className="you-gear"><Icon name="settings" size={22} /></Link>
    </header>
    {v.fields.length > 0 && <section className="list-card" aria-label="About you">
      {v.fields.map((f) => <Link key={f.label} href={v.href!} className="you-kv"><span>{f.label}</span><span>{f.value}</span><Chevron /></Link>)}
    </section>}
    <Group label="Your preferences" facts={v.work} />
    <Group label="Facts about you" facts={v.know} />
    {empty && <p className="you-empty">What your apps learn about you shows up here.</p>}
    <YouAdd />
  </div>;
}
