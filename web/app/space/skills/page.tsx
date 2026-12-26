import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agentDirectory } from "@/lib/data";
import { displayTitle } from "@/lib/content";
import { Badge, Chevron, EmptyState, PageHeader, SavedBy } from "@/components/ui";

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
      <Link href={`/space/doc/${s.id}`} className="skill">
        <span className="grow">
          <h3>{displayTitle(s.title, s.body)}{s.status !== "active" && <Badge tone="quiet">Archived</Badge>}</h3>
          {s.summary && <p>{s.summary}</p>}
          {!builtin && <SavedBy who={w} at={new Date(s.updated_at).toISOString()} />}
        </span>
        <Chevron />
      </Link>
    );
  };
  return (
    <>
      <PageHeader title="Skills" />
      {mine.length ? <div className="list-card">{mine.map((s: any) => <Row key={s.id} s={s} />)}</div>
        : <EmptyState title="No skills of your own yet">Ask any app to “save this as a skill” and every app can follow it.</EmptyState>}
      {builtIn.length > 0 && (
        <section className="section" aria-labelledby="bi-h">
          <div className="section-h"><h2 id="bi-h">Built in</h2></div>
          <div className="list-card">{builtIn.map((s: any) => <Row key={s.id} s={s} />)}</div>
        </section>
      )}
    </>
  );
}
