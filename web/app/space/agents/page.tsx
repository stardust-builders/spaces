import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import type { ReactNode } from "react";
import { ago, plural } from "@/lib/format";
import type { AgentKind } from "@/lib/agents";
import { listApps } from "@/lib/apps";
import { AgentIcon, Chevron, Icon } from "@/components/ui";
import { db } from "@/lib/db";
import { getSetup } from "@/lib/setup";
import { AGENT_CONNECT_APPS, APP_NAMES, matchApp } from "../../../../src/connect-apps";
import { connectedApps } from "../../../../src/connect-status";
import { setupProgress } from "../../../../src/setup-progress";
import { RULES_SUMMARY } from "../../../../src/rules";
import "../apps.css";

export const metadata = { title: "Apps · Spaces" };

export default async function Apps() {
  const c = await requireCtx();
  const [groups, setup, live] = await Promise.all([
    inSpace(c, (tx) => listApps(tx)), getSetup(c.session.accountId), connectedApps(db(), c.session.accountId),
  ]);
  const apps = groups.filter((group) => group.connected.length);
  const disconnected = new Set(groups.filter((group) => !group.connected.length).map((group) => group.key));
  // Daily apps from onboarding that haven't connected yet (blind spots), and typed apps Spaces doesn't support.
  const blind = setupProgress(setup, live).remaining;
  const unsupported = (setup.daily?.other ?? []).filter((name) => !matchApp(name));
  // Every other app Spaces connects to that isn't connected yet, so a second app is always one tap away.
  const have = new Set<string>([...live, ...apps.map((a) => a.key), ...blind]);
  const more = AGENT_CONNECT_APPS.filter((app) => !have.has(app));
  const notify = (name: string) => `mailto:support@stardust.builders?subject=${encodeURIComponent(`Tell me when ${name} works with Spaces`)}`;

  const row = (key: string, href: string, icon: ReactNode, name: string, note?: ReactNode, action?: string) =>
    <Link key={key} href={href} className="apps-row">
      <span className="apps-logo">{icon}</span><b>{name}</b>{note}{action ? <span className="apps-act">{action}</span> : <Chevron />}
    </Link>;
  const logo = (kind: AgentKind) => <AgentIcon kind={kind} px={24} bare />;

  return <div className="apps-page">
    <h1>Apps</h1>

    {apps.length > 0 && <section className="apps-sec">
      <h2 className="group-label">Connected</h2>
      <div className="list-card">
        {apps.map((a) => row(a.key, `/space/agents/${a.key}`, logo(a.kind), a.name,
          <small className={a.active ? undefined : "is-quiet"}>{a.active ? ago(a.lastSeen) : `Quiet for ${plural(Math.max(a.quietDays, 7), "day")}`}</small>))}
      </div>
    </section>}

    <section className="apps-sec">
      <h2 className="group-label">Add an app</h2>
      <div className="list-card">
        {[...blind, ...more].map((app) => row(app, `/connect?app=${app}`, logo(app), APP_NAMES[app], undefined, disconnected.has(app) ? "Connect again" : "Connect"))}
        {groups.filter((group) => !group.connected.length && !AGENT_CONNECT_APPS.some((app) => app === group.key))
          .map((group) => row(group.key, `/space/agents/${group.key}`, logo(group.kind), group.name, <small>Disconnected</small>))}
        {unsupported.map((name) => <a key={name} href={notify(name)} className="apps-row">
          <span className="apps-logo"><AgentIcon kind="generic" px={22} bare /></span><b>{name}</b><small>Not supported yet</small><span className="apps-act">Notify me</span>
        </a>)}
        {row("another", "/connect", <Icon name="plus" size={20} strokeWidth={2} />, "Another app")}
      </div>
    </section>

    <details className="list-card apps-rules">
      <summary className="apps-row"><b>What apps save</b><Chevron /></summary>
      <div>
        <p>They never save passwords, health details or account numbers.</p>
        {RULES_SUMMARY.map((rule) => <p key={rule}>{rule}</p>)}
      </div>
    </details>
  </div>;
}
