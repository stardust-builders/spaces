import Link from "next/link";
import { requireCtx, inSpace, agentNames, nameOf, ago } from "@/lib/space";
import { parseLog } from "../../../../src/manage";
import { Entries } from "@/components/Entries";
import { confirmDoc } from "../actions";

export default async function Review() {
  const c = await requireCtx();
  const { logs, docs, names } = await inSpace(c, async (tx) => ({
    logs: await tx.query(`select d.id, d.revision, d.body, d.shape, d.title, t.slug, t.title topic from documents d left join topics t on t.id=d.topic_id
      where d.status='active' and d.shape in ('log','profile','inbox') and d.body ~ '(^|\\n)- \\d{4}-\\d{2}-\\d{2} · proposed · ' order by d.updated_at desc`),
    docs: await tx.query(`select d.id, d.revision, d.title, d.shape, d.updated_at, r.agent_client_id, t.title topic from documents d
      join revisions r on r.document_id=d.id and r.revision=d.revision left join topics t on t.id=d.topic_id
      where d.status='active' and r.stance='proposed' and d.shape in ('overview','artifact','skill') order by d.updated_at desc limit 50`),
    names: await agentNames(tx),
  }));
  const empty = !docs.length && !logs.length;
  return (
    <div className="wrap">
      <header className="ph1"><h1 className="serif">Needs review</h1>
        <p className="mut">Things your agents saved on their own (proposed). Confirm what&apos;s right, fix or delete the rest. Agents treat confirmed notes as fact.</p></header>
      {empty && <p className="mut">All caught up.</p>}
      {docs.length > 0 && (
        <section className="doc"><div className="dh"><h2 className="serif">Documents</h2></div>
          <ul className="tlist">
            {docs.map((d: any) => (
              <li key={d.id}><Link href={`/space/doc/${d.id}`}><b>{d.topic ? `${d.topic} · ` : ""}{d.title}</b></Link>
                <span className="mut sm">{d.shape} · {nameOf(names, d.agent_client_id)} · {ago(d.updated_at)}</span>
                <form action={confirmDoc} className="inline"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="rev" value={d.revision} /><input type="hidden" name="back" value="/space/review" /><button className="lnk ok">Confirm</button></form>
              </li>
            ))}
          </ul></section>
      )}
      {logs.map((l: any) => (
        <section className="doc" key={l.id}>
          <div className="dh"><h2 className="serif">{l.topic ?? l.title}</h2>
            <span className="acts"><Link className="lnk" href={l.slug ? `/space/topics/${l.slug}` : `/space/doc/${l.id}`}>Open</Link></span></div>
          <Entries docId={l.id} rev={l.revision} entries={parseLog(l.body).filter((e) => e.stance === "proposed")} back="/space/review" />
        </section>
      ))}
    </div>
  );
}
