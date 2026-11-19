import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory } from "@/lib/data";
import { displayTitle } from "@/lib/content";
import { ago } from "@/lib/format";
import { AgentIcon, Badge, Card, EmptyState, Icon, PageHeader } from "@/components/ui";

export const metadata = { title: "Skills · Spaces" };

export default async function Skills() {
  const c = await requireCtx();
  const { skills, who } = await inSpace(c, async (tx) => ({
    skills: await tx.query(`select d.id, d.title, d.slug, d.summary, d.body, d.status, d.updated_at, r.agent_client_id, r.stance from documents d
      left join revisions r on r.document_id=d.id and r.revision=d.revision where d.shape='skill' order by d.status, (d.slug='maintaining-context'), d.updated_at desc`),
    who: await agentDirectory(tx),
  }));
  const mine = skills.filter((s: any) => s.slug !== "maintaining-context");
  const builtIn = skills.filter((s: any) => s.slug === "maintaining-context");
  const Row = ({ s }: { s: any }) => {
    const w = who(s.agent_client_id);
    const builtin = s.slug === "maintaining-context";
    return (
      <Link href={`/space/doc/${s.id}`} className="card skill">
        <span className="skill-ic"><Icon name="skills" /></span>
        <span className="grow">
          <h3>{displayTitle(s.title, s.body)}{builtin && <Badge tone="quiet">Built in</Badge>}{s.stance === "proposed" && <Badge tone="proposed" icon="clock">Needs review</Badge>}{s.status !== "active" && <Badge tone="quiet">Archived</Badge>}</h3>
          {s.summary && <p>{s.summary}</p>}
          {!builtin && <small><AgentIcon kind={w.kind} size="sm" />Saved by {w.name} · {ago(s.updated_at)}</small>}
        </span>
        <Icon name="chevronRight" size={16} />
      </Link>
    );
  };
  return (
    <>
      <PageHeader title="Skills" description="Reusable how-tos every connected agent can follow, like your weekly review or how you compare quotes. Ask any agent to “save this as a skill”." />
      {mine.length ? <div className="skill-list">{mine.map((s: any) => <Row key={s.id} s={s} />)}</div>
        : <EmptyState icon="skills" title="No skills of your own yet">When you walk an agent through a routine you repeat, ask it to save the routine as a skill. Every other agent can then follow it.</EmptyState>}
      {builtIn.length > 0 && (
        <section className="section" aria-labelledby="bi-h">
          <div className="section-h"><h2 id="bi-h">Built in</h2></div>
          <div className="skill-list">{builtIn.map((s: any) => <Row key={s.id} s={s} />)}</div>
        </section>
      )}
    </>
  );
}
