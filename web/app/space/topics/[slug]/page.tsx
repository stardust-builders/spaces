import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, entriesWithAuthors } from "@/lib/data";
import { renderMarkdown } from "@/lib/markdown";
import { cleanMarkdown, displayTitle } from "@/lib/content";
import { PageHeader } from "@/components/ui";
import { EntryItem } from "@/components/space/EntryItem";
import { TopicMenu, ConfirmDocButton } from "@/components/space/TopicMenu";
import { toEntryView } from "@/components/space/views";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: `${decodeURIComponent((await params).slug).replace(/-/g, " ")} · Spaces` };
}

export default async function Topic({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeURIComponent((await params).slug);
  const inbox = slug === "inbox";
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [topic] = await tx.query("select id, title, status, summary from topics where slug=$1", [slug]);
    if (!topic && !inbox) return null;
    const docs = await tx.query(
      `select d.id, d.shape, d.title, d.body, d.revision, d.status, r.stance
         from documents d left join revisions r on r.document_id=d.id and r.revision=d.revision
        where d.topic_id=$1 or ($2 and d.shape='inbox' and d.status='active')
        order by d.updated_at desc`, [topic?.id ?? null, inbox]);
    if (!topic && !docs.length) return null;
    const log = docs.find((doc) => doc.shape === "log" && doc.status === "active");
    const noteDocs = docs.filter((doc) => doc === log || (inbox && doc.shape === "inbox" && doc.status === "active"));
    const who = await agentDirectory(tx);
    const entries = [];
    for (const doc of noteDocs) entries.push(...await entriesWithAuthors(tx, who, doc));
    entries.sort((a, b) => Date.parse(b.at ?? b.date) - Date.parse(a.at ?? a.date));
    return { topic, docs, entries, noteDocs };
  });
  if (!data) notFound();

  const { topic, docs, entries, noteDocs } = data;
  const overview = docs.find((doc) => doc.shape === "overview" && doc.status === "active");
  const overviewBody = overview ? cleanMarkdown(overview.body) : "";
  const artifacts = docs.filter((doc) => doc.shape === "artifact");

  return (
    <div className="simple-page">
      <PageHeader title={inbox ? "Unsorted" : topic.title} crumbs={[{ href: "/space", label: "Home" }]}
        actions={!inbox && <TopicMenu id={topic.id} title={topic.title} status={topic.status} />} />

      {!inbox && (
        <section className="simple-section" aria-labelledby="ov-h">
          <div className="section-h">
            <h2 id="ov-h">Overview</h2>
            {overview && <Link className="morelink" href={`/space/doc/${overview.id}?edit=1`}>Edit<span className="sr"> overview</span></Link>}
          </div>
          {overviewBody ? <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(overviewBody) }} />
            : <p className="mut sm">{topic.summary || "No overview yet."}</p>}
          {overview?.stance === "proposed" && <ConfirmDocButton id={overview.id} rev={overview.revision} />}
        </section>
      )}

      <section className="simple-section" aria-labelledby="log-h">
        <h2 id="log-h">Notes</h2>
        {entries.length ? (
          <ul className="items">
            {entries.map((entry) => <EntryItem key={`${entry.docId}:${entry.line}`} e={toEntryView(entry)} variant="timeline" showPlace={false} />)}
          </ul>
        ) : <p className="mut sm">No notes yet.</p>}
      </section>

      {(artifacts.length > 0 || noteDocs.length > 0 || overview) && (
        <details className="simple-details">
          <summary>Saved pages and history</summary>
          <ul>
            {artifacts.map((doc) => <li key={doc.id}><Link className="morelink" href={`/space/doc/${doc.id}`}>{displayTitle(doc.title, doc.body)}</Link></li>)}
            {noteDocs.map((doc) => <li key={doc.id}><Link className="morelink" href={`/space/doc/${doc.id}`}>{doc.shape === "inbox" ? doc.title : "Note history"}</Link></li>)}
            {overview && <li><Link className="morelink" href={`/space/doc/${overview.id}`}>Overview history</Link></li>}
          </ul>
        </details>
      )}
    </div>
  );
}
