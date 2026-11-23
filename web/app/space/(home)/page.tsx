import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, recentChanges, reviewCount } from "@/lib/data";
import { topicDirectory } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { getSetup } from "@/lib/setup";
import { ago } from "@/lib/format";
import { AgentIcon, Icon } from "@/components/ui";
import { TopicForm } from "@/components/notes/TopicControls";
import { FloatingOnboardPill, OnboardPill, SearchButton } from "@/components/space/HomeClient";

export const metadata = { title: "Your space · Spaces" };

export default async function SpaceHome() {
  const ctx = await requireCtx();
  const [data, setup] = await Promise.all([
    inSpace(ctx, async (tx) => {
      const who = await agentDirectory(tx);
      const [topics, review, recent] = await Promise.all([
        topicDirectory(tx, ctx.p), reviewCount(tx), recentChanges(tx, who, { limit: 5, agentsOnly: true, days: 60 }),
      ]);
      return { topics, review, recent };
    }),
    getSetup(ctx.session.accountId),
  ]);
  const { topics, review, recent } = data;
  const onboarding = !setup.completed_at && !setup.done_at;
  const list = [
    ...topics.filter((t) => (t.slug === "inbox" && t.status === "active") || t.slug === "@you").sort((a, b) => (a.slug === "inbox" ? -1 : b.slug === "inbox" ? 1 : 0)),
    ...topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && t.status === "active"),
  ];
  const initial = (ctx.session.name?.trim() || ctx.session.email || "Y")[0]!.toUpperCase();

  return <div className="space-home">
    <header className="space-home-head">
      <h1>{ctx.spaceName}</h1>
      <span className="space-home-tools">
        <SearchButton />
        <Link className="round-btn round-btn-me" href="/space/settings" aria-label="Settings">{initial}</Link>
      </span>
      {onboarding && <span className="space-home-pill"><OnboardPill /></span>}
    </header>

    {review > 0 && <Link className="review-banner" href="/space/review">
      <span className="review-banner-n">{review}</span>
      <span className="grow">Your agents guessed {review === 1 ? "1 thing" : `${review} things`}. Check {review === 1 ? "it" : "them"}.</span>
      <b>Review</b>
    </Link>}

    <section className="space-home-topics" aria-labelledby="home-topics">
      <h2 id="home-topics" className="home-label">Topics</h2>
      <ul className="home-rows">
        {list.map((t) => <li key={t.slug}><Link href={topicHref(t.slug)}>
          <span className="grow">{t.title}</span><small>{t.count}</small><Icon name="chevronRight" size={16} />
        </Link></li>)}
        <li><TopicForm triggerClass="home-new-topic" /></li>
      </ul>
    </section>

    <section aria-labelledby="home-recent">
      <h2 id="home-recent" className="home-label">Recent</h2>
      {recent.length ? <ul className="home-recent">
        {recent.map((c) => <li key={c.key}>
          <span className="home-recent-ic"><AgentIcon kind={c.who.kind} size="sm" /></span>
          <span className="grow">
            <Link href={c.href}>{c.snippet ?? c.target}</Link>
            <small>{c.who.name} {c.verb}{c.target && c.snippet ? ` ${c.target}` : ""} · {ago(c.at)}</small>
          </span>
        </li>)}
      </ul> : <p className="home-empty">Nothing yet. When an agent saves something, it shows up here.</p>}
      <Link className="home-more" href="/space/activity">All activity</Link>
    </section>

    {onboarding && <FloatingOnboardPill account={ctx.p.accountId} />}
  </div>;
}
