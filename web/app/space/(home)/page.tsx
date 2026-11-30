import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, isOnboarded, recentChanges } from "@/lib/data";
import { topicDirectory } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { getSetup } from "@/lib/setup";
import { agoShort } from "@/lib/format";
import { AgentIcon } from "@/components/ui";
import { AccountMenu, OnboardPill, SearchButton } from "@/components/space/HomeClient";
import { NamePrompt } from "@/components/start/NamePrompt";
import { namePromptState } from "../../../../src/name-prompt";
import { suggestedName } from "../../../../src/onboarding";

export const metadata = { title: "Your space · Spaces" };

export default async function SpaceHome() {
  const ctx = await requireCtx();
  const [data, setup] = await Promise.all([
    inSpace(ctx, async (tx) => {
      const who = await agentDirectory(tx);
      const [topics, recent, skills, onboarded] = await Promise.all([
        topicDirectory(tx, ctx.p), recentChanges(tx, who, { limit: 5, agentsOnly: true, days: 60 }),
        tx.query<{ skills: boolean }>("select exists(select 1 from documents where shape='skill' and status='active') skills").then((r) => r[0]?.skills ?? false),
        isOnboarded(tx),
      ]);
      const askName = onboarded && (await namePromptState(tx, ctx.p)).eligible;
      return { topics, recent, hasSkills: skills, askName };
    }),
    getSetup(ctx.session.accountId),
  ]);
  const { topics, recent, hasSkills } = data;
  const onboarding = !setup.completed_at && !setup.done_at;
  const list = [
    ...topics.filter((t) => t.slug === "@you"),
    ...topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && t.status === "active"),
    ...topics.filter((t) => t.slug === "inbox" && t.status === "active"),
  ];
  const initial = (ctx.session.name?.trim() || ctx.session.email || "Y")[0]!.toUpperCase();

  return <div className="space-home">
    <header className="space-home-head">
      <h1>{ctx.spaceName}</h1>
      <span className="space-home-tools">
        <SearchButton />
        <AccountMenu initial={initial} hasSkills={hasSkills} />
      </span>
      {/* Connecting is the main action, so it stays on Home after onboarding too. */}
      <span className="space-home-pill">{onboarding
        ? <OnboardPill href="/start" />
        : <OnboardPill href="/connect" label="Connect another agent" />}</span>
    </header>

    {data.askName && <NamePrompt suggested={suggestedName(ctx.session)} />}

    <section className="space-home-topics" aria-labelledby="home-topics">
      <h2 id="home-topics" className="home-label">Topics</h2>
      <ul className="home-rows">
        {list.map((t) => <li key={t.slug}><Link href={topicHref(t.slug)}>
          <span className="grow">{t.title}</span><small>{t.count}</small><span className="home-chev" aria-hidden="true">›</span>
        </Link></li>)}
      </ul>
    </section>

    <section aria-labelledby="home-recent">
      <h2 id="home-recent" className="home-label">Recent</h2>
      {recent.length ? <ul className="home-recent">
        {recent.map((c) => <li key={c.key}>
          <span className="home-recent-ic"><AgentIcon kind={c.who.kind} px={14} /></span>
          <span className="grow">
            <Link href={c.href}>{c.snippet ?? c.target}</Link>
            <small>{c.who.name} {c.verb}{c.target && c.snippet ? ` ${c.target}` : ""} · {agoShort(c.at)}</small>
          </span>
        </li>)}
      </ul> : <p className="home-empty">Nothing yet. When an agent saves something, it shows up here.</p>}
    </section>

  </div>;
}
