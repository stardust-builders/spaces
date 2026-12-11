import { requireCtx, inSpace } from "@/lib/space";
import { listAgents } from "@/lib/data";
import { ago } from "@/lib/format";
import { AgentIcon, ButtonLink } from "@/components/ui";
import { RenameAgent } from "@/components/space/Forms";
import { OnboardPill } from "@/components/space/HomeClient";
import { db } from "@/lib/db";
import { getSetup } from "@/lib/setup";
import { APP_NAMES, matchApp } from "../../../../src/connect-apps";
import { connectedApps } from "../../../../src/connect-status";
import { setupProgress } from "../../../../src/setup-progress";
import { NEVER_SAVE, RULES_SUMMARY } from "../../../../src/rules";

export const metadata = { title: "Agents · Spaces" };
const CONNECT = "/connect";

// Mockup D6 (desktop) / M8 (phone).
export default async function Agents() {
  const c = await requireCtx();
  const [agents, setup, live] = await Promise.all([
    inSpace(c, (tx) => listAgents(tx)), getSetup(c.session.accountId), connectedApps(db(), c.session.accountId),
  ]);
  // Daily apps from onboarding that haven't connected yet (blind spots), and typed apps Spaces doesn't support.
  const blind = setupProgress(setup, live).remaining;
  const unsupported = (setup.daily?.other ?? []).filter((name) => matchApp(name) !== "gemini");
  const pillLabel = agents.length ? "Connect another agent" : "Connect your agent";
  const chips = <div className="never-chips">{NEVER_SAVE.map((x) => <span key={x}>Never save {x}</span>)}</div>;

  return <div className="agents-page">
    <header className="agents-head">
      <h1>Agents</h1>
      <span className="agents-head-pill"><OnboardPill size="sm" label={pillLabel} href={CONNECT} /></span>
    </header>

    {!agents.length && !blind.length ? <p className="agents-empty">No agents connected yet. Connect one and it shows up here after its first request.</p>
    : <ul className="agent-list">
      {agents.map((a) => <li key={a.id}>
        <span className="agent-tile"><AgentIcon kind={a.kind} px={19} /></span>
        <span className="grow">
          <b>{a.name}</b>
          <small><i className={a.healthy ? "dot-on" : "dot-off"} aria-hidden="true" />{a.healthy ? "Active" : "Idle"} · {ago(a.lastSeen)}</small>
        </span>
        <details className="agent-rename">
          <summary>Rename</summary>
          <RenameAgent id={a.id} name={a.name} />
          {a.clientName && <p className="mut sm">Reports itself as {a.clientName}{a.clientVersion ? ` ${a.clientVersion}` : ""}</p>}
        </details>
      </li>)}
      {blind.map((app) => <li key={app}>
        <span className="agent-tile agent-tile-off">{APP_NAMES[app][0]}</span>
        <span className="grow"><b>{APP_NAMES[app]}</b><small><i className="dot-warn" aria-hidden="true" />Not connected · a blind spot</small></span>
        <ButtonLink href={`/connect?app=${app}`} variant="primary" size="sm">Connect</ButtonLink>
      </li>)}
      {unsupported.map((name) => <li key={name}>
        <span className="agent-tile agent-tile-off">{name[0]?.toUpperCase()}</span>
        <span className="grow"><b>{name}</b><small>You told us you use this</small></span>
        <span className="agent-unsupported">Not supported yet</span>
      </li>)}
    </ul>}

    <section className="rules-section" aria-labelledby="rules-title">
      <h2 id="rules-title">Rules</h2>
      <p>How every agent reads and saves. Agents get these each time they connect.</p>
      <div className="rules-box">{RULES_SUMMARY.map((rule) => <div key={rule}>{rule}</div>)}</div>
      {chips}
    </section>

    <details className="rules-card-m">
      <summary>
        <span className="rules-card-top"><b>Rules</b></span>
        <span className="rules-card-desc">How every agent reads and saves. Agents get these each time they connect.</span>
        {chips}
      </summary>
      <div className="rules-box">{RULES_SUMMARY.map((rule) => <div key={rule}>{rule}</div>)}</div>
    </details>

  </div>;
}
