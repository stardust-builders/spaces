import Link from "next/link";
import { requireCtx, inSpace, ago } from "@/lib/space";

export default async function Topics({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const all = (await searchParams).all === "1";
  const c = await requireCtx();
  const topics = await inSpace(c, (tx) => tx.query(
    `select t.slug, t.title, t.summary, t.status, t.updated_at,
            (select count(*) from documents d where d.topic_id=t.id and d.shape='artifact' and d.status='active')::int artifacts
       from topics t ${all ? "" : "where t.status<>'archived'"} order by (t.slug='inbox'), t.updated_at desc`));
  return (
    <div className="wrap">
      <header className="ph1"><h1 className="serif">Topics</h1>
        <p className="mut">Projects, areas and people. Each has a living overview, a log of decisions and facts, and saved artifacts.</p></header>
      <ul className="tlist big">
        {topics.map((t: any) => (
          <li key={t.slug}>
            <Link href={`/space/topics/${t.slug}`}><b>{t.title}</b></Link>
            {t.status !== "active" && <span className="pill">{t.status}</span>}
            <span className="mut sm">{t.artifacts ? `${t.artifacts} artifacts · ` : ""}updated {ago(t.updated_at)}</span>
            {t.summary && <p className="mut sm">{t.summary}</p>}
          </li>
        ))}
      </ul>
      <Link className="lnk" href={all ? "/space/topics" : "/space/topics?all=1"}>{all ? "Hide archived" : "Show archived"}</Link>
    </div>
  );
}
