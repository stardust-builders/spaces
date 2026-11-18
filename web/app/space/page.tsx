import Link from "next/link";
import { QUOTAS } from "../../../src/config";
import { requireCtx, inSpace, agentNames, nameOf, ago } from "@/lib/space";

const KIND: Record<string, string> = { create: "created", append: "added to", replace: "rewrote", replace_section: "updated", meta: "updated", confirm: "confirmed", confirm_entry: "confirmed an entry in", edit_entry: "edited an entry in", delete_entry: "removed an entry from", restore: "restored", };

export default async function Overview() {
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const names = await agentNames(tx);
    const [st] = await tx.query(`select bytes_used::bigint bytes, (select count(*) from documents)::int docs from spaces where id=$1`, [c.p.spaceId]);
    const activity = await tx.query(
      `select r.document_id, r.revision, r.agent_client_id, r.stance, r.change_kind, r.created_at, d.title, d.shape, t.slug, t.title topic
         from revisions r join documents d on d.id=r.document_id left join topics t on t.id=d.topic_id
        where d.shape <> 'guide' order by r.created_at desc limit 20`);
    const topics = await tx.query(
      `select t.id, t.slug, t.title, t.summary, t.status, t.updated_at,
              (select count(*) from regexp_matches(coalesce(l.body,''), '^- \\d{4}', 'gm'))::int entries
         from topics t left join documents l on l.topic_id=t.id and l.shape='log' and l.status='active'
        where t.status<>'archived' order by (t.slug='inbox'), t.updated_at desc limit 12`);
    const agents = await tx.query("select agent_id, client_name, display_name, last_seen from agents where agent_id not like 'web%' and agent_id<>'system' order by last_seen desc limit 6");
    return { names, st, activity, topics, agents };
  });
  const pct = Math.min(100, Math.round((Number(data.st.bytes) / QUOTAS.spaceBytes) * 100));
  return (
    <div className="wrap">
      <header className="ph1">
        <h1 className="serif">{c.spaceName}</h1>
        <p className="mut">Everything your agents know about you, and who wrote it. Edit or delete anything.</p>
      </header>

      {!data.agents.length && (
        <div className="callout">
          <b>No agents connected yet.</b> Connect one and ask it to remember something; it shows up here within seconds.
          <Link className="obtn sm" href="/start#connect">Connect an agent</Link>
        </div>
      )}

      <section className="cols">
        <div>
          <h2 className="serif">Recent activity</h2>
          {data.activity.length ? (
            <ul className="feedlist">
              {data.activity.map((a: any) => (
                <li key={`${a.document_id}-${a.revision}`}>
                  <span className="who">{nameOf(data.names, a.agent_client_id)}</span>{" "}
                  <span className="mut">{KIND[a.change_kind] ?? a.change_kind}</span>{" "}
                  <Link href={a.slug ? `/space/topics/${a.slug}` : `/space/doc/${a.document_id}`}>{a.topic ? `${a.topic} · ${a.shape}` : a.title}</Link>
                  <span className={`pill ${a.stance}`}>{a.stance}</span>
                  <time>{ago(a.created_at)}</time>
                </li>
              ))}
            </ul>
          ) : <p className="mut">Nothing yet.</p>}
        </div>
        <div>
          <h2 className="serif">Topics</h2>
          <ul className="tlist">
            {data.topics.map((t: any) => (
              <li key={t.id}>
                <Link href={`/space/topics/${t.slug}`}><b>{t.title}</b></Link>
                {t.status !== "active" && <span className="pill">{t.status}</span>}
                <span className="mut sm">{t.entries} entries · {ago(t.updated_at)}</span>
                {t.summary && <p className="mut sm">{t.summary}</p>}
              </li>
            ))}
          </ul>
          <Link className="lnk" href="/space/topics">All topics →</Link>

          <h2 className="serif" style={{ marginTop: 28 }}>Agents</h2>
          <ul className="tlist">
            {data.agents.map((a: any) => (
              <li key={a.agent_id}><b>{nameOf(data.names, a.agent_id)}</b> <span className="mut sm">last seen {ago(a.last_seen)}</span></li>
            ))}
          </ul>
          <div className="meter" title={`${(Number(data.st.bytes) / 1e6).toFixed(1)} MB of ${QUOTAS.spaceBytes / 1e6} MB`}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="mut sm">{data.st.docs} documents · {(Number(data.st.bytes) / 1e6).toFixed(1)} MB of {QUOTAS.spaceBytes / 1e6} MB beta storage (incl. history)</p>
        </div>
      </section>
    </div>
  );
}
