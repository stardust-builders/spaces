import Link from "next/link";
import { requireCtx, inSpace, agentNames, nameOf, ago } from "@/lib/space";

export default async function Skills() {
  const c = await requireCtx();
  const { skills, names } = await inSpace(c, async (tx) => ({
    skills: await tx.query(`select d.id, d.title, d.summary, d.status, d.updated_at, r.agent_client_id from documents d
      left join revisions r on r.document_id=d.id and r.revision=d.revision where d.shape='skill' order by d.status, d.title`),
    names: await agentNames(tx),
  }));
  return (
    <div className="wrap">
      <header className="ph1"><h1 className="serif">Skills</h1>
        <p className="mut">Reusable procedures (SKILL.md) every connected agent can follow. Ask any agent to save a workflow as a skill.</p></header>
      <ul className="tlist big">
        {skills.map((s: any) => (
          <li key={s.id}><Link href={`/space/doc/${s.id}`}><b>{s.title}</b></Link>
            {s.status !== "active" && <span className="pill">{s.status}</span>}
            <span className="mut sm">{nameOf(names, s.agent_client_id)} · {ago(s.updated_at)}</span>
            {s.summary && <p className="mut sm">{s.summary}</p>}</li>
        ))}
      </ul>
    </div>
  );
}
