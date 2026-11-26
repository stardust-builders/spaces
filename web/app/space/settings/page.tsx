import Link from "next/link";
import { SignOutButton } from "@/components/ui/client";
import { requireCtx, inSpace } from "@/lib/space";
import { listAgents } from "@/lib/data";
import { DeleteAccount, RenameAgent, RenameSpace } from "@/components/space/Forms";

export const metadata = { title: "Settings · Spaces" };

export default async function Settings() {
  const c = await requireCtx();
  const agents = await inSpace(c, (tx) => listAgents(tx));

  return (
    <>
      <section className="simple-section" aria-label="Space name">
        <RenameSpace name={c.spaceName} />
      </section>
      <section className="simple-section" aria-labelledby="agents-heading">
        <h2 id="agents-heading">Agents</h2>
        <Link className="btn btn-secondary" href="/start?step=5&from=agents">Connect an app</Link>
        {agents.length ? (
          <ul className="settings-agents">
            {agents.map((agent) => (
              <li key={agent.id}>
                <details className="simple-details">
                  <summary>{agent.name}<span className="sr">, rename app</span></summary>
                  <RenameAgent id={agent.id} name={agent.name} />
                </details>
              </li>
            ))}
          </ul>
        ) : <p className="mut sm">No apps connected yet.</p>}
      </section>
      <section className="simple-section" aria-labelledby="data-heading">
        <h2 id="data-heading">Data</h2>
        <div className="settings-actions">
          <a className="btn btn-secondary" href="/space/export" download>Export data</a>
          <Link className="morelink" href="/space/settings/keys">Access keys</Link>
        </div>
      </section>
      <section className="simple-section" aria-labelledby="account-heading">
        <h2 id="account-heading">Account</h2>
        {c.session.email && <p className="mut">{c.session.email}</p>}
        <SignOutButton className="morelink" />
        <details className="simple-details">
          <summary>Delete account</summary>
          <DeleteAccount />
        </details>
      </section>
    </>
  );
}
