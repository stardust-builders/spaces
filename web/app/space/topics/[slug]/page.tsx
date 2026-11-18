import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx, inSpace, agentNames, nameOf, ago } from "@/lib/space";
import { renderMarkdown } from "@/lib/markdown";
import { parseLog, LOG_LINE } from "../../../../../src/manage";
import { Entries } from "@/components/Entries";
import { Danger } from "@/components/SpaceUi";
import { deleteTopic, topicStatus, confirmDoc } from "../../actions";

export default async function Topic({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [t] = await tx.query("select * from topics where slug=$1", [decodeURIComponent(slug)]);
    if (!t) return null;
    const docs = await tx.query(
      `select d.id, d.shape, d.title, d.slug, d.body, d.revision, d.status, d.updated_at, r.agent_client_id, r.stance
         from documents d left join revisions r on r.document_id=d.id and r.revision=d.revision
        where d.topic_id=$1 order by d.shape, d.updated_at desc`, [t.id]);
    return { t, docs, names: await agentNames(tx) };
  });
  if (!data) notFound();
  const { t, docs, names } = data;
  const overview = docs.find((d: any) => d.shape === "overview" && d.status === "active");
  const log = docs.find((d: any) => d.shape === "log" && d.status === "active");
  const artifacts = docs.filter((d: any) => d.shape === "artifact");
  const back = `/space/topics/${t.slug}`;
  const logRest = log ? log.body.split("\n").filter((l: string) => !LOG_LINE.test(l)).join("\n").replace(/^# .*\n/, "").trim() : "";
  return (
    <div className="wrap">
      <header className="ph1">
        <div className="crumbs"><Link href="/space/topics">Topics</Link></div>
        <h1 className="serif">{t.title} {t.status !== "active" && <span className="pill">{t.status}</span>}</h1>
        {t.summary && <p className="mut">{t.summary}</p>}
        <div className="bar">
          <form action={topicStatus} className="inline">
            <input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value={back} />
            <select name="status" defaultValue={t.status} className="field sm">
              {["active", "paused", "done", "archived"].map((s) => <option key={s}>{s}</option>)}
            </select>
            <button className="lnk">Set status</button>
          </form>
          <form action={deleteTopic}>
            <input type="hidden" name="id" value={t.id} />
            <Danger question={`Delete “${t.title}” permanently, with its overview, log, artifacts and all history? This can't be undone.`}>Delete topic</Danger>
          </form>
        </div>
      </header>

      {overview && (
        <section className="doc">
          <div className="dh"><h2 className="serif">Overview</h2>
            <span className="prov">rev {overview.revision} · {nameOf(names, overview.agent_client_id)} · <span className={`pill ${overview.stance}`}>{overview.stance}</span> · {ago(overview.updated_at)}</span>
            <span className="acts">
              {overview.stance === "proposed" && <form action={confirmDoc}><input type="hidden" name="id" value={overview.id} /><input type="hidden" name="rev" value={overview.revision} /><input type="hidden" name="back" value={back} /><button className="lnk ok">Confirm</button></form>}
              <Link className="lnk" href={`/space/doc/${overview.id}?edit=1`}>Edit</Link>
              <Link className="lnk" href={`/space/doc/${overview.id}`}>History</Link>
            </span>
          </div>
          <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(overview.body.replace(/^# .*\n/, "")) }} />
        </section>
      )}

      {log && (
        <section className="doc">
          <div className="dh"><h2 className="serif">Log</h2>
            <span className="prov">rev {log.revision} · last by {nameOf(names, log.agent_client_id)} · {ago(log.updated_at)}</span>
            <span className="acts"><Link className="lnk" href={`/space/doc/${log.id}`}>History</Link></span>
          </div>
          <Entries docId={log.id} rev={log.revision} entries={parseLog(log.body)} back={back} />
          {logRest && <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(logRest) }} />}
        </section>
      )}

      {artifacts.length > 0 && (
        <section className="doc">
          <div className="dh"><h2 className="serif">Artifacts</h2></div>
          <ul className="tlist">
            {artifacts.map((a: any) => (
              <li key={a.id}><Link href={`/space/doc/${a.id}`}><b>{a.title}</b></Link>
                {a.status !== "active" && <span className="pill">{a.status}</span>}
                <span className="mut sm">{nameOf(names, a.agent_client_id)} · <span className={`pill ${a.stance}`}>{a.stance}</span> · {ago(a.updated_at)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
