import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, entriesWithAuthors } from "@/lib/data";
import { renderMarkdown } from "@/lib/markdown";
import { cleanMarkdown, displayTitle } from "@/lib/content";
import { ago, plural } from "@/lib/format";
import { Badge, ButtonLink, Card, CardHeader, EmptyState, Icon, PageHeader, StanceBadge, AgentIcon } from "@/components/ui";
import { EntryItem } from "@/components/space/EntryItem";
import { ConfirmAllButton } from "@/components/space/ConfirmAll";
import { TopicMenu, ConfirmDocButton } from "@/components/space/TopicMenu";
import { toEntryView } from "@/components/space/views";

const STATUS: Record<string, string> = { active: "Active", paused: "Paused", done: "Done", archived: "Archived" };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: `${decodeURIComponent((await params).slug).replace(/-/g, " ")} · Spaces` };
}

export default async function Topic({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [t] = await tx.query("select * from topics where slug=$1", [decodeURIComponent(slug)]);
    if (!t) return null;
    const who = await agentDirectory(tx);
    const docs = await tx.query(
      `select d.id, d.shape, d.title, d.body, d.revision, d.status, d.updated_at, r.agent_client_id, r.stance
         from documents d left join revisions r on r.document_id=d.id and r.revision=d.revision
        where d.topic_id=$1 order by d.updated_at desc`, [t.id]);
    const log = docs.find((d: any) => d.shape === "log" && d.status === "active");
    const ov = docs.find((d: any) => d.shape === "overview" && d.status === "active");
    // Who wrote the overview's content (a confirm by you doesn't make you the author).
    const [author] = ov ? await tx.query("select agent_client_id, created_at from revisions where document_id=$1 and change_kind not in ('confirm','meta') order by revision desc limit 1", [ov.id]) : [];
    return { t, docs, who, entries: log ? await entriesWithAuthors(tx, who, log) : [], log, author };
  });
  if (!data) notFound();
  const { t, docs, who, entries, log, author } = data;
  const inbox = t.slug === "inbox";
  const title = inbox ? "Unsorted" : t.title;
  const overview = docs.find((d: any) => d.shape === "overview" && d.status === "active");
  const artifacts = docs.filter((d: any) => d.shape === "artifact");
  const ovBody = overview ? cleanMarkdown(overview.body) : "";
  const ovWho = author ? who(author.agent_client_id) : overview ? who(overview.agent_client_id) : null;
  const confirmedByYou = overview && overview.stance === "confirmed" && ovWho?.kind !== "you" && who(overview.agent_client_id).kind === "you";
  const newestConfirmed = entries.filter((e) => e.stance === "confirmed" && e.at).map((e) => e.at!).sort().pop();
  const stale = overview && newestConfirmed && new Date(newestConfirmed) > new Date(author?.created_at ?? overview.updated_at);
  const proposed = entries.filter((e) => e.stance === "proposed");
  const sorted = [...entries].reverse();

  return (
    <>
      <PageHeader crumbs={[{ href: "/space/topics", label: "Topics" }]}
        title={<>{title}{t.status !== "active" && <Badge tone="quiet">{STATUS[t.status]}</Badge>}</>}
        description={inbox ? "Notes agents saved without a clear topic. Confirm the ones worth keeping, or ask an agent to file them under a topic." : t.summary || undefined}
        actions={!inbox && <TopicMenu id={t.id} title={t.title} status={t.status} />} />

      <div className="topic-layout">
        <div className="col">
          {!inbox && (
            <Card aria-labelledby="ov-h">
              <CardHeader title={<span id="ov-h">Overview</span>}>
                {overview && <ButtonLink href={`/space/doc/${overview.id}?edit=1`} size="sm" variant="ghost" icon="edit">Edit</ButtonLink>}
              </CardHeader>
              <div className="card-b">
                {overview ? (
                  <>
                    <div className="prov" style={{ marginBottom: 12 }}>
                      {ovWho && <AgentIcon kind={ovWho.kind} size="sm" />}<span>Written by {ovWho?.name} · {ago(author?.created_at ?? overview.updated_at)}{confirmedByYou ? " · confirmed by you" : ""}</span>
                      {overview.stance === "proposed" && <><StanceBadge stance="proposed" /><ConfirmDocButton id={overview.id} rev={overview.revision} /></>}
                    </div>
                    {stale && <div className="notice info"><Icon name="info" size={16} /><span>The log below has newer confirmed notes than this overview. Ask an agent to “update the {t.title} overview”, or edit it yourself.</span></div>}
                    {ovBody ? <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(ovBody) }} />
                      : <p className="mut sm">No overview yet. Agents write a short summary of where things stand here.</p>}
                  </>
                ) : <p className="mut sm">No overview yet. Agents write a short summary of where things stand here.</p>}
              </div>
            </Card>
          )}

          <Card aria-labelledby="log-h">
            <CardHeader title={<span id="log-h">{inbox ? "Notes" : "Decisions & notes"}</span>}>
              {proposed.length > 1 && log && <ConfirmAllButton ids={[log.id]} n={proposed.length} label={title} />}
            </CardHeader>
            <div className="card-b">
              {sorted.length ? (
                <ul className="items timeline">
                  {sorted.map((e) => <EntryItem key={`${e.docId}:${e.line}`} e={toEntryView(e)} variant="timeline" showPlace={false} />)}
                </ul>
              ) : <EmptyState small icon="sparkle" title="No notes yet">When an agent records a decision or fact about {title}, it appears here with who saved it and when.</EmptyState>}
            </div>
          </Card>
        </div>

        <div className="col">
          <Card aria-labelledby="facts-h">
            <CardHeader level={3} title={<span id="facts-h">At a glance</span>} />
            <div className="card-b">
              <dl className="meta" style={{ marginTop: 0 }}>
                <dt>Status</dt><dd style={{ fontFamily: "inherit" }}>{STATUS[t.status]}</dd>
                <dt>Notes</dt><dd style={{ fontFamily: "inherit" }}>{entries.length}{proposed.length ? ` (${proposed.length} to review)` : ""}</dd>
                <dt>Updated</dt><dd style={{ fontFamily: "inherit" }}>{ago(t.updated_at)}</dd>
                <dt>Started</dt><dd style={{ fontFamily: "inherit" }}>{ago(t.created_at)}</dd>
              </dl>
            </div>
          </Card>
          <Card aria-labelledby="art-h">
            <CardHeader level={3} title={<span id="art-h">Pages</span>} />
            <div className="card-b">
              {artifacts.length ? (
                <ul className="side-list">
                  {artifacts.map((a: any) => (
                    <li key={a.id}><Link href={`/space/doc/${a.id}`}><Icon name="file" size={16} /><span className="grow"><b>{displayTitle(a.title, a.body)}</b>
                      <small>{who(a.agent_client_id).name} · {ago(a.updated_at)}{a.stance === "proposed" ? " · needs review" : ""}{a.status !== "active" ? " · archived" : ""}</small></span></Link></li>
                  ))}
                </ul>
              ) : <p className="mut sm">Comparisons, drafts and plans your agents save for {title} show up here.</p>}
            </div>
          </Card>
          {log && <p className="mut sm"><Link className="textlink" href={`/space/doc/${log.id}`}>Version history of the notes</Link>{overview && <> · <Link className="textlink" href={`/space/doc/${overview.id}`}>of the overview</Link></>}</p>}
          {!inbox && <p className="mut sm">{plural(entries.length, "note")} · {plural(artifacts.length, "page")}</p>}
        </div>
      </div>
    </>
  );
}
