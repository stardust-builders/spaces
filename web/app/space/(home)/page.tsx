import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, isOnboarded, recentChanges } from "@/lib/data";
import { listApps } from "@/lib/apps";
import { appName, crossAppLine, crossAppUse, topicsInProgress } from "@/lib/home";
import { topicDirectory } from "@/lib/notes";
import { topicHref } from "@/lib/note-links";
import { getSetup } from "@/lib/setup";
import { agoShort } from "@/lib/format";
import { AgentIcon } from "@/components/ui";
import { OnboardPill, SearchButton } from "@/components/space/HomeClient";
import { NamePrompt } from "@/components/start/NamePrompt";
import { namePromptState } from "../../../../src/name-prompt";
import { suggestedName } from "../../../../src/onboarding";
import { Icon } from "@/components/ui/Icon";
import "@/components/storage/zdr.css";
import "../home-space.css";

export const metadata = { title: "Your space · Spaces" };

const TOPICS_SHOWN = 4;
const chevron = <svg className="sh-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
/** Agents add "(keywords: …)" for search; people shouldn't see it. */
const clean = (s: string) => s.replace(/\s*\(keywords?:[^)]*\)\s*$/i, "").trim();
/** "7m ago", "2h ago", but "yesterday" and "Dec 3" as they are. */
const since = (at: string) => { const a = agoShort(at); return /^\d+[mhd]$/.test(a) ? `${a} ago` : a; };
const notesLabel = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;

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
  const allTopics = data.topics.filter((t) => t.slug !== "@you" && t.kind === "user" && t.status !== "archived").length;
  // Things apps learned, not Spaces' own housekeeping (summaries, filing).
  // Work in progress (activity notes) isn't something learned; it surfaces as the topic's In progress tag instead.
  const known = data.recent.filter((c) => c.snippet && c.who.kind !== "spaces" && c.entryKind !== "activity");
  // The newest thing learned leads the page; the next two follow under Recently learned.
  const [hero, ...rest] = known.slice(0, 3);
  const latest = apps[0];
  const topicTitle = new Map(data.topics.map((t) => [t.slug, t.title]));
  const place = (c: (typeof known)[number]) => c.topicSlug === "profile" ? "About you" : (c.topicSlug && topicTitle.get(c.topicSlug)) || c.target || "Your space";
  const initial = (ctx.session.name?.trim() || ctx.session.email || "Y")[0]!.toUpperCase();

  return <div className="space-home sh">
    <header className="sh-head">
      <h1>{ctx.spaceName}</h1>
      <span className="sh-tools">
        <SearchButton />
        <Link className="sh-me" href="/space/you" aria-label={ctx.storage ? "You. Zero Data Retention is on" : "You"}><span>{initial}</span>
          {ctx.storage && <i className="zdr-badge" aria-hidden="true"><Icon name="lock" size={10} strokeWidth={2.4} /></i>}</Link>
      </span>
    </header>

    {onboarding && !latest && <div className="sh-pill"><OnboardPill href="/start" /></div>}
    {data.askName && <NamePrompt suggested={suggestedName(ctx.session)} />}

    {latest ? <section className="sh-hero">
      <Link className="sh-hero-apps" href="/space/agents">
        <span className="sh-stack" aria-hidden="true">{apps.slice(0, 4).map((a) => <span key={a.key}><AgentIcon kind={a.kind} px={15} /></span>)}</span>
        <span className="grow">
          <b>{apps.length === 1 ? "1 app connected" : `${apps.length} apps in sync`}</b>
          <small><i className={latest.active ? "on" : "off"} aria-hidden="true" />{hero ? `${appName(hero.who.kind, hero.who.name)} saved ${since(hero.at)}` : `${latest.name} · ${since(latest.lastSeen)}`}</small>
        </span>
        {chevron}
      </Link>
      {hero && <Link className="sh-hero-latest" href={hero.href}>
        <span className="sh-hero-lab">Just learned</span>
        <span className="sh-hero-q">{clean(hero.snippet!)}</span>
        <small>{appName(hero.who.kind, hero.who.name)} · {place(hero)} · {agoShort(hero.at)}</small>
      </Link>}
      {use && <p className="sh-proof">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 7h10l-3-3M17 17H7l3 3" /></svg>
        {crossAppLine(use)}
      </p>}
    </section> : !onboarding && <div className="sh-pill"><OnboardPill href="/connect" /></div>}

    {topics.length > 0 && <section className="sh-section" aria-labelledby="home-topics">
      <div className="sh-label-row"><h2 id="home-topics" className="sh-label">Topics</h2><Link href="/space/topics">All {allTopics}</Link></div>
      <ul className="sh-tiles">
        {topics.slice(0, TOPICS_SHOWN).map((t, i) => <li key={t.slug}><Link href={topicHref(t.slug)} className={`sh-tile sh-tint-${i}`}>
          {inProgress.has(t.slug) && <span className="sh-tag">In progress</span>}
          <b>{t.title}</b>
          <small>{notesLabel(t.count)}{t.updatedAt ? ` · ${agoShort(t.updatedAt)}` : ""}</small>
        </Link></li>)}
      </ul>
    </section>}

    {(rest.length > 0 || !hero) && <section className="sh-section" aria-labelledby="home-recent">
      <div className="sh-label-row"><h2 id="home-recent" className="sh-label">Recently learned</h2>{rest.length > 0 && <Link href="/space/activity">All activity</Link>}</div>
      {rest.length ? <ul className="sh-learned">
        {rest.map((c) => <li key={c.key}>
          <span className="sh-learned-ic"><AgentIcon kind={c.who.kind} px={14} /></span>
          <span className="grow">
            <Link href={c.href}>{clean(c.snippet!)}</Link>
            <small>{appName(c.who.kind, c.who.name)} · {place(c)} · {agoShort(c.at)}</small>
          </span>
        </li>)}
      </ul> : <p className="sh-empty">Nothing yet. When an app saves something, it shows up here.</p>}
    </section>}
  </div>;
}
