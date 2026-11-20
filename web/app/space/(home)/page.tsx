import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, listAgents, reviewCount, topicCards } from "@/lib/data";
import { parseProfile } from "@/lib/content";
import { parseLog } from "../../../../src/manage";
import { plural } from "@/lib/format";
import { ButtonLink, PageHeader } from "@/components/ui";

export const metadata = { title: "Your space · Spaces" };

export default async function Home() {
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [profile] = await tx.query("select id, body from documents where shape='profile' and status='active' limit 1");
    const who = await agentDirectory(tx);
    const inboxDocs = await tx.query("select body from documents where shape='inbox' and status='active'");
    const inboxNotes = inboxDocs.flatMap((doc) => parseLog(doc.body));
    return { profile, inboxNotes, topics: await topicCards(tx, who, { status: "all" }), review: await reviewCount(tx), agents: await listAgents(tx) };
  });
  const profile = parseProfile(data.profile?.body ?? "");
  const facts = profile.sections.flatMap((s) => s.facts.filter((f) => f.stance !== "proposed"));
  const topics = data.topics.filter((t) => !t.isInbox && t.status !== "archived");
  const hasArchived = data.topics.some((t) => !t.isInbox && t.status === "archived");
  const inbox = data.topics.find((t) => t.isInbox);
  const unsorted = (inbox?.entries ?? 0) + data.inboxNotes.length;
  const unsortedNew = (inbox?.proposed ?? 0) + data.inboxNotes.filter((note) => note.stance === "proposed").length;
  const empty = !data.agents.length && !topics.length && !facts.length && !unsorted && !data.review && !hasArchived;

  return (
    <div className="simple-page">
      <PageHeader title={c.spaceName} />
      {empty ? (
        <div className="simple-empty">
          <p>Connect an agent to start saving notes in your space.</p>
          <ButtonLink href="/start" variant="primary">Connect an agent</ButtonLink>
        </div>
      ) : (
        <>
          <section className="simple-section" aria-labelledby="about-heading">
            <div className="section-h">
              <h2 id="about-heading">About you</h2>
              {data.profile && <Link className="morelink" href={`/space/doc/${data.profile.id}?edit=1`}>Edit<span className="sr"> profile</span></Link>}
            </div>
            {facts.length > 0 ? (
              <ul className="facts">{facts.slice(0, 3).map((fact, i) => <li key={i}>{fact.text}</li>)}</ul>
            ) : <p className="mut sm">Nothing saved yet.</p>}
          </section>
          <section className="simple-section" aria-labelledby="topics-heading">
            <h2 id="topics-heading">Topics</h2>
            {topics.length || unsorted ? (
              <ul className="topic-rows">
                {topics.map((topic) => (
                  <li key={topic.id}>
                    <Link href={`/space/topics/${topic.slug}`}>
                      <span className="topic-row-body">
                        <b>{topic.title}</b>
                        {topic.summary && <small>{topic.summary}</small>}
                      </span>
                      {topic.proposed > 0 && <small className="topic-new">{topic.proposed} new</small>}
                    </Link>
                  </li>
                ))}
                {unsorted > 0 && <li>
                  <Link href="/space/topics/inbox">
                    <span className="topic-row-body"><b>Unsorted</b><small>{plural(unsorted, "note")}</small></span>
                    {unsortedNew > 0 && <small className="topic-new">{unsortedNew} new</small>}
                  </Link>
                </li>}
              </ul>
            ) : <p className="mut sm">No topics yet.</p>}
            {hasArchived && <Link className="morelink" href="/space/topics?status=archived">Archived topics</Link>}
          </section>
          {data.review > 0 && <Link className="morelink" href="/space/review">{plural(data.review, "new note")} to review <span aria-hidden="true">→</span></Link>}
        </>
      )}
    </div>
  );
}
