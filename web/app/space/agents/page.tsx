import { requireCtx, inSpace } from "@/lib/space";
import { listAgents } from "@/lib/data";
import { ago } from "@/lib/format";
import { AgentIcon, ButtonLink, Card, Dot, EmptyState, PageHeader } from "@/components/ui";
import { RenameAgent } from "@/components/space/Forms";
import { db } from "@/lib/db";
import { getSetup, setupHref } from "@/lib/setup";
import { APP_NAMES } from "../../../../src/connect-apps";
import { connectedApps } from "../../../../src/connect-status";
import { setupProgress } from "../../../../src/setup-progress";

export const metadata = { title: "Connected apps · Spaces" };

export default async function Agents() {
  const c = await requireCtx();
  const [agents, setup, live] = await Promise.all([
    inSpace(c, (tx) => listAgents(tx)), getSetup(c.session.accountId), connectedApps(db(), c.session.accountId),
  ]);
  // Daily apps from onboarding that haven't connected yet, and typed apps Spaces doesn't support.
  const blind = setupProgress(setup, live).remaining;
  const unsupported = setup.daily?.other ?? [];
  return (
    <>
      <PageHeader title="Connected apps" description="Every app that has connected to your space. Rename them so your history reads well, like “Claude on my laptop”."
        actions={agents.length ? <ButtonLink href="/start?step=1" variant="primary" icon="plus">Connect an app</ButtonLink> : undefined} />
      {!agents.length ? (
        <EmptyState icon="agents" title="No apps connected yet" action={<ButtonLink href="/start?step=1" variant="primary" iconRight="arrowRight">Connect an app</ButtonLink>}>
          Add Spaces to ChatGPT, Claude, Claude Code, Cursor or Grok. Each one shows up here after its first request.
        </EmptyState>
      ) : (
        <div className="agent-cards">
          {agents.map((a) => (
            <Card key={a.id} as="article" className="agent-card" aria-label={a.name}>
              <div className="top">
                <AgentIcon kind={a.kind} size="lg" />
                <span className="grow"><b>{a.name}</b><small><Dot ok={a.healthy} label={a.healthy ? "Active" : "Idle"} />{a.healthy ? "Active" : "Idle"} · last seen {ago(a.lastSeen)}</small></span>
              </div>
              <dl>
                <div><dt>Requests (7 days)</dt><dd>{a.calls7}</dd></div>
                <div><dt>Edits</dt><dd>{a.writes}</dd></div>
                <div><dt>Connected</dt><dd>{a.firstSeen ? ago(a.firstSeen) : "–"}</dd></div>
              </dl>
              <RenameAgent id={a.id} name={a.name} />
              {a.clientName && <p className="mut sm">Reports itself as {a.clientName}{a.clientVersion ? ` ${a.clientVersion}` : ""}</p>}
            </Card>
          ))}
        </div>
      )}
      {(blind.length > 0 || unsupported.length > 0) && <section className="daily-apps" aria-labelledby="daily-apps">
        <h2 id="daily-apps">Other apps you use daily</h2>
        <ul>
          {blind.map((app) => <li key={app}><span className="grow"><b>{APP_NAMES[app]}</b><small>Not connected · a blind spot for your other apps</small></span>
            <ButtonLink href={setupHref(2, app)} variant="secondary">Connect</ButtonLink></li>)}
          {unsupported.map((name) => <li key={name}><span className="grow"><b>{name}</b><small>You told us you use this</small></span>
            <span className="daily-unsupported">Not supported yet</span></li>)}
        </ul>
      </section>}
      <p className="mut sm" style={{ marginTop: 24, maxWidth: "62ch" }}>To disconnect an app, remove Spaces in that app’s settings. Apps that use an access key stop working when you revoke the key in Settings → Access keys.</p>
    </>
  );
}
