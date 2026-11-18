import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx, inSpace, agentNames, nameOf, ago } from "@/lib/space";
import { renderMarkdown, stripFrontmatter } from "@/lib/markdown";
import { parseLog, LOG_LINE } from "../../../../../src/manage";
import { Entries } from "@/components/Entries";
import { Danger } from "@/components/SpaceUi";
import { archiveDoc, confirmDoc, deleteDoc, editDoc, restoreDoc } from "../../actions";

const uuid = /^[0-9a-f-]{36}$/i;

export default async function Doc({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rev?: string; edit?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  if (!uuid.test(id)) notFound();
  const c = await requireCtx();
  const data = await inSpace(c, async (tx) => {
    const [d] = await tx.query("select d.*, t.slug t_slug, t.title t_title from documents d left join topics t on t.id=d.topic_id where d.id=$1", [id]);
    if (!d) return null;
    const revs = await tx.query("select revision, agent_client_id, stance, change_kind, created_at, octet_length(body) len from revisions where document_id=$1 order by revision desc limit 200", [id]);
    const view = q.rev ? (await tx.query("select revision, body from revisions where document_id=$1 and revision=$2", [id, Number(q.rev)]))[0] : null;
    return { d, revs, view, names: await agentNames(tx) };
  });
  if (!data) notFound();
  const { d, revs, view, names } = data;
  const cur = revs[0];
  const back = `/space/doc/${d.id}`;
  const editable = d.shape !== "guide";
  const entries = ["log", "profile", "inbox"].includes(d.shape) ? parseLog(d.body) : [];
  const body = d.shape === "skill" ? stripFrontmatter(d.body) : entries.length && d.shape === "log" ? d.body.split("\n").filter((l: string) => !LOG_LINE.test(l)).join("\n") : d.body;
  const hid = (extra: Record<string, string | number> = {}) => (<>
    <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} />
    {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
  </>);

  return (
    <div className="wrap">
      <header className="ph1">
        <div className="crumbs">{d.t_slug ? <Link href={`/space/topics/${d.t_slug}`}>{d.t_title}</Link> : <Link href="/space">Overview</Link>} · <code>{d.path}</code></div>
        <h1 className="serif">{d.title} {d.status !== "active" && <span className="pill">{d.status}</span>}</h1>
        <p className="prov">rev {d.revision} · {nameOf(names, cur?.agent_client_id)} · <span className={`pill ${cur?.stance}`}>{cur?.stance}</span> · {ago(d.updated_at)}</p>
        {editable && !view && (
          <div className="bar">
            {cur?.stance === "proposed" && <form action={confirmDoc}>{hid({ rev: d.revision })}<button className="lnk ok">Confirm</button></form>}
            {!q.edit && <Link className="lnk" href={`${back}?edit=1`}>Edit</Link>}
            {!["profile"].includes(d.shape) && <form action={archiveDoc}>{hid({ status: d.status === "active" ? "archived" : "active" })}<button className="lnk">{d.status === "active" ? "Archive" : "Unarchive"}</button></form>}
            {!["profile"].includes(d.shape) && <form action={deleteDoc}>{hid({ back: d.t_slug ? `/space/topics/${d.t_slug}` : "/space" })}<Danger question="Delete this document and its whole history permanently?">Delete permanently</Danger></form>}
          </div>
        )}
      </header>

      {view ? (
        <section className="doc">
          <div className="dh"><h2 className="serif">Version {view.revision}</h2>
            <span className="acts">
              <form action={restoreDoc}>{hid({ revision: view.revision })}<button className="lnk ok">Restore this version</button></form>
              <Link className="lnk" href={back}>Back to current</Link>
            </span></div>
          <pre className="raw">{view.body}</pre>
        </section>
      ) : q.edit && editable ? (
        <section className="doc">
          <form action={editDoc} className="editor">
            {hid({ rev: d.revision })}
            <textarea name="body" className="field mono" defaultValue={d.body} rows={Math.min(40, Math.max(12, d.body.split("\n").length + 2))} />
            <div className="bar"><button className="obtn">Save as new version</button><Link className="lnk" href={back}>Cancel</Link>
              <span className="mut sm">Markdown. Saved as confirmed by you; older versions stay in the history.</span></div>
          </form>
        </section>
      ) : (
        <section className="doc">
          {entries.length > 0 && <Entries docId={d.id} rev={d.revision} entries={entries} back={back} />}
          {d.shape !== "profile" || !entries.length
            ? <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(body) }} />
            : <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(d.body.split("\n").filter((l: string) => !LOG_LINE.test(l)).join("\n")) }} />}
        </section>
      )}

      <section className="doc">
        <div className="dh"><h2 className="serif">History</h2><span className="mut sm">{revs.length} versions</span></div>
        <table className="hist">
          <tbody>
            {revs.map((r: any) => (
              <tr key={r.revision} className={view?.revision === r.revision ? "sel" : ""}>
                <td><Link href={`${back}?rev=${r.revision}`}>v{r.revision}</Link></td>
                <td>{nameOf(names, r.agent_client_id)}</td>
                <td className="mut">{r.change_kind.replace(/_/g, " ")}</td>
                <td><span className={`pill ${r.stance}`}>{r.stance}</span></td>
                <td className="mut">{ago(r.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
