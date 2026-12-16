import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx, inSpace } from "@/lib/space";
import { ago } from "@/lib/format";
import { listApps } from "@/lib/apps";
import { canRevokeOAuth } from "@/lib/workos-app-access";
import { AgentIcon } from "@/components/ui";
import { RenameAgent } from "@/components/space/Forms";
import { DisconnectApp } from "@/components/space/DisconnectApp";
import { AGENT_CONNECT_APPS } from "../../../../../src/connect-apps";
import "../../apps.css";

export const metadata = { title: "App · Spaces" };

export default async function AppDetail({ params }: { params: Promise<{ app: string }> }) {
  const { app } = await params;
  const c = await requireCtx(`/space/agents/${app}`);
  const group = (await inSpace(c, (tx) => listApps(tx))).find((a) => a.key === app);
  if (!group) notFound();
  const oauthAvailable = canRevokeOAuth();
  const canDisconnect = (id: string) => id !== "oauth" && (!id.startsWith("oauth:") || oauthAvailable);
  const showDisconnectAll = group.connected.length > 0 && group.connected.every((a) => canDisconnect(a.id));
  const connectHref = AGENT_CONNECT_APPS.some((key) => key === app) ? `/connect?app=${app}` : "/connect";
  const listed = app === "claude" || app === "chatgpt";

  return <div className="apps-page">
    <header className="apps-head">
      <h1>{group.name}</h1>
      <p>{group.connected.length ? `${group.connected.length} ${group.connected.length === 1 ? "connection" : "connections"}` : "Disconnected"}</p>
    </header>
    <section className="apps-sec">
      <div className="apps-card apps-leave">
        {listed && !!group.connected.length && <Link href={connectHref} className="apps-pill">Setup guide</Link>}
        {showDisconnectAll ? <>
          <p>You can disconnect {group.name} and keep your saved notes.</p>
          <DisconnectApp app={app} name={group.name} usesKey={group.connected.some((a) => !a.id.startsWith("oauth:"))} />
        </> : group.connected.length ? <>
          <p>To disconnect, remove Spaces in {group.name}’s settings. Your saved notes stay in Spaces.</p>
          {!listed && <Link href={connectHref} className="apps-text-btn">Set up again</Link>}
        </> : <>
          <p>Open the setup guide to connect {group.name} again.</p>
          <Link href={connectHref} className="apps-pill">Connect again</Link>
        </>}
      </div>
    </section>
    {group.connected.length > 0 && <section className="apps-sec">
      <h2 className="apps-lbl">Connections</h2>
      <div className="apps-card">
        {group.connected.map((a) => <div key={a.id} className="apps-conn">
          <div className="apps-row apps-row-plain">
            <span className="apps-tile"><AgentIcon kind={a.kind} px={22} /></span>
            <span className="apps-main">
              <b>{a.name}</b>
              <small>Last used {ago(a.lastSeen)}</small>
            </span>
          </div>
          <details className="apps-rename">
            <summary>Manage connection</summary>
            <RenameAgent id={a.id} name={a.name} />
            {canDisconnect(a.id) && group.connected.length > 1 &&
              <DisconnectApp app={app} name={a.name} agent={a.id} usesKey={!a.id.startsWith("oauth:")} />}
          </details>
        </div>)}
      </div>
    </section>}
  </div>;
}
