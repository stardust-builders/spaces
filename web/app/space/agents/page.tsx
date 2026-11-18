import { requireCtx, inSpace, ago } from "@/lib/space";
import { agentLabel } from "../../../../src/agents";
import { renameAgent } from "../actions";

export default async function Agents() {
  const c = await requireCtx();
  const agents = await inSpace(c, (tx) => tx.query(
    `select a.*, (select count(*) from calls k where k.account_id=a.account_id and k.agent_id=a.agent_id and k.ts > now() - interval '7 days')::int calls7,
            (select count(*) from revisions r where r.agent_client_id=a.agent_id)::int writes
       from agents a where a.agent_id not like 'web%' and a.agent_id<>'system' order by a.last_seen desc`));
  return (
    <div className="wrap">
      <header className="ph1"><h1 className="serif">Agents</h1>
        <p className="mut">Every app that has connected to your space. Names come from the app; rename them so the history reads well (e.g. “Claude on laptop”).</p></header>
      {!agents.length && <p className="mut">No agents yet. <a className="lnk" href="/start#connect">Connect one</a>.</p>}
      <table className="hist wide">
        <thead><tr><th>Name</th><th>App reports</th><th>Last seen</th><th>Calls (7d)</th><th>Edits</th></tr></thead>
        <tbody>
          {agents.map((a: any) => (
            <tr key={a.agent_id}>
              <td>
                <form action={renameAgent} className="inline">
                  <input type="hidden" name="agent" value={a.agent_id} /><input type="hidden" name="back" value="/space/agents" />
                  <input name="name" className="field sm" defaultValue={agentLabel(a.agent_id, a.client_name, a.display_name)} maxLength={40} aria-label="Agent name" />
                  <button className="lnk">Rename</button>
                </form>
              </td>
              <td className="mut sm">{a.client_name ?? "—"}{a.client_version ? ` ${a.client_version}` : ""}<br /><code className="sm">{a.agent_id.replace(/^oauth:/, "")}</code></td>
              <td className="mut">{ago(a.last_seen)}</td>
              <td>{a.calls7}</td>
              <td>{a.writes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mut sm" style={{ marginTop: 16 }}>To disconnect an app, remove the Spaces connector in that app. Access keys can be revoked under Access keys.</p>
    </div>
  );
}
