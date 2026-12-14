import { notFound } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";
import { ago } from "@/lib/format";
import { listApps } from "@/lib/apps";
import { AgentIcon } from "@/components/ui";
import { RenameAgent } from "@/components/space/Forms";
import "../../apps.css";

export const metadata = { title: "App · Spaces" };

export default async function AppDetail({ params }: { params: Promise<{ app: string }> }) {
  const { app } = await params;
  const c = await requireCtx(`/space/agents/${app}`);
  const group = (await inSpace(c, (tx) => listApps(tx))).find((a) => a.key === decodeURIComponent(app));
  if (!group) notFound();
  return <div className="apps-page">
    <header className="apps-head">
      <h1>{group.name}</h1>
      <p>{group.agents.length === 1 ? "1 connection" : `${group.agents.length} connections`}. Rename one to tell them apart.</p>
    </header>
    <section className="apps-sec">
      <div className="apps-card">
        {group.agents.map((a) => <div key={a.id} className="apps-conn">
          <div className="apps-row apps-row-plain">
            <span className="apps-tile"><AgentIcon kind={a.kind} px={22} /></span>
            <span className="apps-main">
              <b>{a.name}</b>
              <small><i className={`apps-dot${a.healthy ? "" : " apps-dot-warn"}`} aria-hidden="true" />{a.healthy ? "Active" : "Idle"} · {ago(a.lastSeen)}</small>
              {a.clientName && <small>Reports itself as {a.clientName}{a.clientVersion ? ` ${a.clientVersion}` : ""}</small>}
            </span>
          </div>
          <details className="apps-rename">
            <summary>Rename</summary>
            <RenameAgent id={a.id} name={a.name} />
          </details>
        </div>)}
      </div>
    </section>
    <section className="apps-sec">
      <h2 className="apps-lbl">Disconnect</h2>
      <div className="apps-card apps-leave">
        <b>Remove Spaces in {group.name}</b>
        Open {group.name}&apos;s connector or MCP settings and remove Spaces. It stops reading and saving right away. What it already saved stays in your space.
      </div>
    </section>
  </div>;
}
