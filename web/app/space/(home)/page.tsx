import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, isOnboarded, recentChanges, type Change } from "@/lib/data";
import { listApps } from "@/lib/apps";
import { appName, crossAppLine, crossAppUse, topicsInProgress } from "@/lib/home";
import { topicDirectory } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { getSetup } from "@/lib/setup";
import { ago, plural } from "@/lib/format";
import { AgentIcon, Chevron } from "@/components/ui";
import { OnboardPill, SearchButton } from "@/components/space/HomeClient";
import { NamePrompt } from "@/components/start/NamePrompt";
import { namePromptState } from "../../../../src/name-prompt";
import { suggestedName } from "../../../../src/onboarding";
import { Icon } from "@/components/ui/Icon";
import "../home-space.css";

export const metadata = { title: "Your space · Spaces" };

const TOPICS_SHOWN = 4;
/** Agents add "(keywords: …)" for search; people shouldn't see it. */
const clean = (s: string) => s.replace(/\s*\(keywords?:[^)]*\)\s*$/i, "").trim();

/** Where a saved note came from: the app's logo, its topic, and when. */
function Source({ c, place, onDark }: { c: Change; place: string; onDark?: boolean }) {
  return <small className="sh-source">
    <AgentIcon kind={c.who.kind} size="sm" px={14} bare={!onDark} /><span className="sr">{appName(c.who.kind, c.who.name)}</span>
    <span className="sh-place">{place}</span><time dateTime={c.at}>{ago(c.at)}</time>
  </small>;
}

export default async function SpaceHome() {
  const ctx = await requireCtx();
  const [data, setup] = await Promise.all([
    inSpace(ctx, async (tx) => {
      // One transaction runs one query at a time anyway; topicDirectory also refreshes the index topicsInProgress reads.
      const topics = await topicDirectory(tx, ctx.p);
      const who = await agentDirectory(tx);
      const recent = await recentChanges(tx, who, { limit: 12, agentsOnly: true, days: 60 });
      const apps = await listApps(tx);
      const use = await crossAppUse(tx);
      const inProgress = await topicsInProgress(tx);
      const onboarded = await isOnboarded(tx);
      const askName = onboarded && (await namePromptState(tx, ctx.p)).eligible;
      return { topics, recent, apps, use, inProgress, askName };
    }),
    getSetup(ctx.session.accountId),
  ]);
  const { apps, use, inProgress } = data;
  const onboarding = !setup.completed_at && !setup.done_at;
  // Most recently active first; empty topics stay out of the way (they're still under All topics).
  const topics = data.topics.filter((t) => !["@you", "inbox"].includes(t.slug) && t.kind === "user" && t.status === "active" && t.count > 0)
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  // Things apps learned, not Spaces' own housekeeping (summaries, filing).
  // Work in progress (activity notes) isn't something learned; it surfaces as the topic's In progress tag instead.
  const known = data.recent.filter((c) => c.snippet && c.who.kind !== "spaces" && c.entryKind !== "activity");
  // The newest thing learned leads the page; the next two follow under Recently saved.
  const [hero, ...rest] = known.slice(0, 3);
  const latest = apps[0];
  const topicTitle = new Map(data.topics.map((t) => [t.slug, t.title]));
  const place = (c: (typeof known)[number]) => c.topicSlug === "profile" ? "About you" : (c.topicSlug && topicTitle.get(c.topicSlug)) || c.target || "Your space";

  return <div className="space-home sh">
    <header className="sh-head">
      <h1>{ctx.spaceName}</h1>
      <span className="sh-tools">
        {ctx.storage && <Link className="round-btn sh-zdr" href="/settings/storage" aria-label="Zero Data Retention is on"><Icon name="lock" size={19} /></Link>}
        <SearchButton />
      </span>
    </header>

    {onboarding && !latest && <OnboardPill href="/start" />}
    {data.askName && <NamePrompt suggested={suggestedName(ctx.session)} />}

    {latest ? <section className="sh-hero">
      <Link className="sh-hero-apps" href="/space/agents">
        <span className="sh-stack" aria-hidden="true">{apps.slice(0, 4).map((a) => <span key={a.key}><AgentIcon kind={a.kind} px={15} /></span>)}</span>
        <span className="grow">
          <b>{plural(apps.length, "app")} connected</b>
          {latest.active ? use && <small>{crossAppLine(use)}</small> : <small className="is-quiet">Last used {ago(latest.lastSeen)}</small>}
        </span>
        <Chevron />
      </Link>
      {hero && <Link className="sh-hero-latest" href={hero.href}>
        <span className="sh-hero-q">{clean(hero.snippet!)}</span>
        <Source c={hero} place={place(hero)} onDark />
      </Link>}
    </section> : !onboarding && <OnboardPill href="/connect" />}

    {topics.length > 0 && <section className="sh-section" aria-labelledby="home-topics">
      <div className="sh-label-row"><h2 id="home-topics" className="group-label">Topics</h2><Link href="/space/topics" aria-label="See all topics">See all</Link></div>
      <ul className="sh-tiles">
        {topics.slice(0, TOPICS_SHOWN).map((t) => <li key={t.slug}><Link href={topicHref(t.slug)} className="sh-tile">
          <b>{t.title}</b>
          {inProgress.has(t.slug) ? <small className="is-now">In progress</small> : t.updatedAt && <small>{ago(t.updatedAt)}</small>}
        </Link></li>)}
      </ul>
    </section>}

    {(rest.length > 0 || !hero) && <section className="sh-section" aria-labelledby="home-recent">
      <div className="sh-label-row"><h2 id="home-recent" className="group-label">Recently saved</h2>{rest.length > 0 && <Link href="/space/activity" aria-label="See all activity">See all</Link>}</div>
      {rest.length ? <ul className="list-card">
        {rest.map((c) => <li key={c.key}><Link className="sh-saved" href={c.href}>
          <span className="grow">{clean(c.snippet!)}<Source c={c} place={place(c)} /></span>
          <Chevron />
        </Link></li>)}
      </ul> : <p className="sh-empty">Notes your apps save show up here.</p>}
    </section>}
  </div>;
}
