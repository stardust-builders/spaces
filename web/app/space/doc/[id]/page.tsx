import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory, entriesWithAuthors } from "@/lib/data";
import { renderMarkdown, stripFrontmatter } from "@/lib/markdown";
import { cleanMarkdown, displayTitle } from "@/lib/content";
import { lineDiff } from "@/lib/diff";
import { LOG_LINE } from "../../../../../src/manage";
import { ago, shortDate } from "@/lib/format";
import { AgentIcon, Badge, ButtonLink, Card, CardHeader, Icon, PageHeader, StanceBadge } from "@/components/ui";
import { EntryItem } from "@/components/space/EntryItem";
import { DocEditor, DocMenu, RestoreButton } from "@/components/space/DocEditor";
import { ConfirmDocButton } from "@/components/space/TopicMenu";
import { toEntryView } from "@/components/space/views";

const uuid = /^[0-9a-f-]{36}$/i;
/** Log storage lines ("- 2026-11-05 · confirmed · decision — text") read as "Nov 5 · decision: text" in diffs. */
const humanLine = (s: string) => { const m = s.match(LOG_LINE); return m ? `${shortDate(`${m[1]}T12:00:00Z`)} · ${m[3]}${m[2] === "proposed" ? " (proposed)" : ""}: ${m[4]}` : s.replace(/^# (.*) — log$/, "$1 notes"); };
const KIND: Record<string, string> = {
  create: "created it", append: "added a note", replace: "rewrote it", replace_section: "updated a section", meta: "changed its status", confirm: "confirmed it",
  confirm_entry: "confirmed a note", edit_entry: "edited a note", delete_entry: "removed a note", restore: "restored an older version",
};
const SHAPE: Record<string, string> = { overview: "Overview", log: "Notes", artifact: "Page", skill: "Skill", profile: "Profile", inbox: "Unsorted", guide: "Guide" };

export default async function Doc({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rev?: string; edit?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  if (!uuid.test(id)) notFound();
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [d] = await tx.query("select d.*, t.slug t_slug, t.title t_title from documents d left join topics t on t.id=d.topic_id where d.id=$1", [id]);
    if (!d) return null;
    const who = await agentDirectory(tx);
    const revs = await tx.query("select revision, agent_client_id, stance, change_kind, created_at from revisions where document_id=$1 order by revision desc limit 200", [id]);
    const view = q.rev ? (await tx.query("select revision, body, agent_client_id, created_at from revisions where document_id=$1 and revision=$2", [id, Number(q.rev)]))[0] : null;
    const prev = view ? (await tx.query("select body from revisions where document_id=$1 and revision=$2", [id, view.revision - 1]))[0] : null;
    const entries = ["log", "inbox"].includes(d.shape) ? await entriesWithAuthors(tx, who, d) : [];
    return { d, revs, view, prev, who, entries };
  });
  if (!data) notFound();
  const { d, revs, view, prev, who, entries } = data;
  const cur = revs[0];
  const back = `/space/doc/${d.id}`;
  const editable = d.shape !== "guide";
  const title = d.shape === "overview" ? `${d.t_title} overview` : d.shape === "log" ? `${d.t_slug === "inbox" ? "Unsorted" : d.t_title} notes` : displayTitle(d.title, d.body);
  const crumbs = d.t_slug ? [{ href: `/space/topics/${d.t_slug}`, label: d.t_slug === "inbox" ? "Unsorted" : d.t_title }]
    : d.shape === "skill" ? [{ href: "/space/skills", label: "Skills" }] : d.shape === "profile" ? [{ href: "/space/profile", label: "Profile" }] : [{ href: "/space", label: "Home" }];
  const body = d.shape === "skill" ? stripFrontmatter(d.body) : d.body;
  const shown = cleanMarkdown(body, { dropLog: entries.length > 0 });
  const curWho = who(cur?.agent_client_id);
  const isLog = ["log", "inbox"].includes(d.shape);

  return (
    <div className="page narrow" style={{ padding: 0 }}>
      <PageHeader crumbs={crumbs}
        title={<>{title}{d.status !== "active" && <Badge tone="quiet">Archived</Badge>}</>}
        actions={editable && !view && !q.edit ? <>
          {cur?.stance === "proposed" && !isLog && <ConfirmDocButton id={d.id} rev={d.revision} />}
          {!isLog && <ButtonLink href={`${back}?edit=1`} variant="secondary" icon="edit" scroll={false}>Edit</ButtonLink>}
          <DocMenu id={d.id} title={title} status={d.status} back={d.t_slug ? `/space/topics/${d.t_slug}` : "/space"} canArchive={!["profile", "guide"].includes(d.shape)} />
        </> : undefined}>
        <div className="prov" style={{ marginTop: 10 }}>
          <AgentIcon kind={curWho.kind} size="sm" /><span>{curWho.name} {KIND[cur?.change_kind] ?? "updated it"} · {ago(d.updated_at)}</span>
          {cur?.stance === "proposed" && !isLog && <StanceBadge stance="proposed" />}
        </div>
      </PageHeader>

      {view ? (
        <Card aria-labelledby="v-h">
          <CardHeader title={<span id="v-h">Version {view.revision}</span>}>
            {view.revision !== d.revision && <RestoreButton id={d.id} revision={view.revision} isLog={isLog} />}
            <Link className="btn btn-ghost btn-sm" href={back}>Back to current</Link>
          </CardHeader>
          <div className="card-b">
            <p className="mut sm" style={{ marginBottom: 12 }}>{who(view.agent_client_id).name} · {shortDate(view.created_at)} · {prev ? `changes from version ${view.revision - 1}` : "first version"}</p>
            <div className="diff" role="region" aria-label={`Changes in version ${view.revision}`}>
              {(prev ? lineDiff(prev.body, view.body, 3) : view.body.split("\n").map((s: string) => ({ t: "add", s }))).map((l: any, i: number) => <div key={i} className={l.t}>{(isLog ? humanLine(l.s) : l.s) || " "}</div>)}
            </div>
          </div>
        </Card>
      ) : q.edit && editable && !isLog ? (
        <Card className="doc-card"><DocEditor id={d.id} rev={d.revision} body={d.body} back={back}
          hint={d.shape === "skill" ? "Keep the frontmatter (name, description) at the top: agents use it to find the skill." : undefined} /></Card>
      ) : (
        <Card className="doc-card">
          {entries.length > 0 && <ul className="items timeline" style={{ marginBottom: shown ? 24 : 0 }}>
            {[...entries].reverse().map((e) => <EntryItem key={`${e.docId}:${e.line}`} e={toEntryView(e)} variant="timeline" showPlace={false} />)}
          </ul>}
          {shown && !isLog ? <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(shown) }} /> : !entries.length && <p className="mut">This page is empty.</p>}
        </Card>
      )}

      <section className="section" aria-labelledby="h-h">
        <div className="section-h"><h2 id="h-h">Version history</h2><span className="mut sm">{revs.length === 1 ? "1 version" : `${revs.length} versions`}</span></div>
        <Card>
          <div className="card-b">
            <ul className="versions">
              {revs.map((r: any) => {
                const w = who(r.agent_client_id);
                return (
                  <li key={r.revision}>
                    <Link href={`${back}?rev=${r.revision}`} aria-current={view?.revision === r.revision ? "true" : undefined} scroll={false}>
                      <AgentIcon kind={w.kind} size="sm" />
                      <span className="grow"><b>{w.name} {KIND[r.change_kind] ?? "changed it"}</b><small>Version {r.revision} · {ago(r.created_at)}</small></span>
                      {r.stance === "proposed" && <Badge tone="proposed">proposed</Badge>}
                      <Icon name="chevronRight" size={16} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
        <details className="disclose" style={{ marginTop: 16 }}>
          <summary><Icon name="chevronRight" size={14} />Details</summary>
          <dl className="meta">
            <dt>Type</dt><dd>{SHAPE[d.shape] ?? d.shape}</dd>
            <dt>Path</dt><dd>{d.path}</dd>
            <dt>ID</dt><dd>{d.id}</dd>
            <dt>Version</dt><dd>{d.revision}</dd>
          </dl>
        </details>
      </section>
    </div>
  );
}
