import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, listAgents, recentChanges, reviewQueue, topicCards, isOnboarded } from "@/lib/data";
import { parseProfile } from "@/lib/content";
import { plural } from "@/lib/format";
import { ButtonLink, Card, CardHeader, EmptyState, Icon } from "@/components/ui";
import { EntryItem, DocItem } from "@/components/space/EntryItem";
import { AgentLine, ChangeLine, TopicCardView, UnsortedCard, toDocView, toEntryView } from "@/components/space/views";

export const metadata = { title: "Your space · Spaces" };

export default async function Home() {
  const c = await requireCtx();
  const d = await inSpace(c, async (tx) => {
    const who = await agentDirectory(tx);
    const [prof] = await tx.query("select id, body from documents where shape='profile' and status='active' limit 1");
    const [notes] = await tx.query(`select coalesce(sum((select count(*) from regexp_matches(body, '^- \\d{4}-\\d{2}-\\d{2} · ', 'gm'))), 0)::int n
      from documents where status='active' and shape in ('log','profile','inbox')`);
    return {
      prof, notes: notes.n as number, onboarded: await isOnboarded(tx),
      review: await reviewQueue(tx, who), topics: await topicCards(tx, who), agents: await listAgents(tx),
      changes: await recentChanges(tx, who, { limit: 6, agentsOnly: true }),
    };
  });
  const profile = parseProfile(d.prof?.body ?? "");
  const topics = d.topics.filter((t) => !t.isInbox);
  const inbox = d.topics.find((t) => t.isInbox);
  const facts = profile.sections.flatMap((s) => s.facts.filter((f) => f.stance !== "proposed").map((f) => ({ ...f, heading: s.heading })));
  const isEmpty = !d.agents.length && !topics.length && !facts.length;

  if (isEmpty) {
    return (
      <>
        <header className="home-h"><div><span className="eyebrow">Your space</span><h1>{c.spaceName}</h1>
          <p className="lede">This is where everything your AI agents learn about you will live: your profile, your projects and the decisions you make along the way.</p></div></header>
        <EmptyState icon="agents" title="Connect your first agent"
          action={<ButtonLink href="/start" variant="primary" size="lg" iconRight="arrowRight">{d.onboarded ? "Connect an agent" : "Set up your space"}</ButtonLink>}>
          Add Spaces to ChatGPT, Claude, Cursor or any MCP app. Then just talk as usual: facts, preferences and decisions show up here, signed by the agent that saved them.
        </EmptyState>
        <div className="topic-grid" style={{ marginTop: 32 }} aria-label="What will appear here">
          {[["profile", "Profile", "Who you are and how you like to work: preferences, constraints, style."],
            ["topics", "Topics", "Projects and areas of your life, each with a living overview and a log of decisions."],
            ["review", "Review", "Anything an agent guesses waits for your OK before other agents treat it as fact."]].map(([i, t, p]) => (
            <Card key={t} as="div" className="topic-card"><span className="skill-ic"><Icon name={i} /></span><h3>{t}</h3><p>{p}</p></Card>
          ))}
        </div>
      </>
    );
  }

  const top = [...d.review.entries.slice(0, 3)];
  const docSlots = Math.max(0, 3 - top.length);
  return (
    <>
      <header className="home-h">
        <div className="grow">
          <span className="eyebrow">Your space</span>
          <h1>{c.spaceName}</h1>
          {profile.summary && <p className="lede">{profile.summary}</p>}
          <div className="stats">
            <Link className="stat" href="/space/topics"><b>{topics.length}</b>{topics.length === 1 ? "topic" : "topics"}</Link>
            <Link className="stat" href="/space/activity"><b>{d.notes}</b>{d.notes === 1 ? "note" : "notes"}</Link>
            <Link className="stat" href="/space/agents"><b>{d.agents.length}</b>{d.agents.length === 1 ? "agent" : "agents"}</Link>
            {d.review.count > 0 && <Link className="stat" href="/space/review" style={{ borderColor: "var(--warn-line)" }}><b style={{ color: "var(--warn)" }}>{d.review.count}</b>to review</Link>}
          </div>
        </div>
      </header>

      <div className="home-grid">
        <div className="col">
          {d.review.count > 0 && (
            <Card className="review-card" aria-labelledby="rv-h">
              <CardHeader title={<span id="rv-h">Needs your review <span className="count">{d.review.count}</span></span>}>
                <Link className="morelink" href="/space/review">Review all<Icon name="arrowRight" size={14} /></Link>
              </CardHeader>
              <div className="card-b">
                <p className="mut sm">Agents saved these on their own. Confirm what&apos;s right; other agents then treat it as fact.</p>
                <ul className="items">
                  {top.map((e) => <EntryItem key={`${e.docId}:${e.line}`} e={toEntryView(e)} />)}
                  {d.review.docs.slice(0, docSlots).map((x) => <DocItem key={x.id} d={toDocView(x)} />)}
                </ul>
              </div>
            </Card>
          )}

          <section aria-labelledby="tp-h">
            <div className="section-h"><h2 id="tp-h">Topics</h2><Link className="morelink" href="/space/topics">All topics<Icon name="arrowRight" size={14} /></Link></div>
            {topics.length ? (
              <div className="topic-grid">{topics.slice(0, 6).map((t) => <TopicCardView key={t.id} t={t} />)}</div>
            ) : (
              <EmptyState small icon="topics" title="No topics yet">Ask an agent to “start a topic for my kitchen renovation”, or just mention a project; it files notes under it.</EmptyState>
            )}
            {inbox && inbox.entries > 0 && <UnsortedCard t={inbox} />}
          </section>

          <Card aria-labelledby="rl-h">
            <CardHeader title={<span id="rl-h">Recently learned</span>}><Link className="morelink" href="/space/activity">All activity<Icon name="arrowRight" size={14} /></Link></CardHeader>
            <div className="card-b">
              {d.changes.length ? <ul className="feed">{d.changes.slice(0, 5).map((ch) => <ChangeLine key={ch.key} c={ch} />)}</ul>
                : <p className="mut sm" style={{ padding: "8px 0" }}>Nothing yet. When an agent saves something, it shows up here with what it saved.</p>}
            </div>
          </Card>
        </div>

        <div className="col">
          <Card aria-labelledby="pf-h">
            <CardHeader title={<span id="pf-h">About you</span>}><Link className="morelink" href="/space/profile">Edit<Icon name="edit" size={14} /></Link></CardHeader>
            <div className="card-b">
              {facts.length ? (
                <>
                  <ul className="facts">{facts.slice(0, 7).map((f, i) => <li key={i}>{f.text}</li>)}</ul>
                  {facts.length > 7 && <Link className="morelink" href="/space/profile">{plural(facts.length - 7, "more fact")}<Icon name="arrowRight" size={14} /></Link>}
                </>
              ) : <p className="mut sm">Nothing yet. Tell any agent a preference (“I like short answers”) and it lands here.</p>}
            </div>
          </Card>

          <Card aria-labelledby="ag-h">
            <CardHeader title={<span id="ag-h">Agents</span>}><Link className="morelink" href="/space/agents">Manage<Icon name="arrowRight" size={14} /></Link></CardHeader>
            <div className="card-b">
              {d.agents.length ? <ul className="agents-list">{d.agents.slice(0, 5).map((a) => <AgentLine key={a.id} a={a} />)}</ul>
                : <p className="mut sm">No agents connected yet.</p>}
            </div>
            <div className="card-f"><ButtonLink href="/start" variant="secondary" size="sm" icon="plus" block>Connect another agent</ButtonLink></div>
          </Card>
        </div>
      </div>
    </>
  );
}
