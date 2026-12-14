import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { agoShort } from "@/lib/format";
import { listApps } from "@/lib/apps";
import { AgentIcon, Icon } from "@/components/ui";
import { db } from "@/lib/db";
import { getSetup } from "@/lib/setup";
import { AGENT_CONNECT_APPS, APP_NAMES, matchApp } from "../../../../src/connect-apps";
import { connectedApps } from "../../../../src/connect-status";
import { setupProgress } from "../../../../src/setup-progress";
import { RULES_SUMMARY } from "../../../../src/rules";
import "../apps.css";

const ago = (d: string) => { const s = agoShort(d); return /^\d/.test(s) ? `${s} ago` : s === "now" ? "just now" : s; };
export const metadata = { title: "Apps · Spaces" };

const Chev = () => <svg className="apps-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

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

  return <div className="apps-page">
    <header className="apps-head">
      <h1>Apps</h1>
      <p>Each app reads and saves to the same memory. What one learns, the others know.</p>
    </header>

    {apps.length ? <section className="apps-sec">
      <h2 className="apps-lbl">Connected</h2>
      <div className="apps-card">
        {apps.map((a) => {
          const parts = [a.surface, a.connected.length > 1 && a.key !== "claude" ? `${a.connected.length} connections` : null].filter(Boolean);
          return <Link key={a.key} href={`/space/agents/${a.key}`} className="apps-row">
            <span className="apps-tile"><AgentIcon kind={a.kind} px={22} /></span>
            <span className="apps-main">
              <b>{a.name}</b>
              {a.active
                ? <small><i className="apps-dot" aria-hidden="true" />{[...parts, ago(a.lastSeen)].join(" · ")}</small>
                : <small className="apps-warn"><i className="apps-dot apps-dot-warn" aria-hidden="true" />Quiet for {n(Math.max(a.quietDays, 7), "day")}</small>}
              <small>{a.active ? `${n(a.reads7, "read")}, ${n(a.saves7, "save")} this week` : "No recent activity."}</small>
            </span>
            <Chev />
          </Link>;
        })}
      </div>
      <p className="apps-note">Tap an app to manage its access.</p>
    </section> : <p className="apps-empty">No apps connected yet.</p>}

    <section className="apps-sec">
      <h2 className="apps-lbl">Add an app</h2>
      <div className="apps-card">
        {blind.map((app) => <div key={app} className="apps-row">
          <span className="apps-tile"><AgentIcon kind={app} px={22} /></span>
          <span className="apps-main"><b>{APP_NAMES[app]}</b><small>{disconnected.has(app) ? "Disconnected" : "You said you use it daily"}</small></span>
          <Link href={`/connect?app=${app}`} className="apps-pill">{disconnected.has(app) ? "Connect again" : "Connect"}</Link>
        </div>)}
        {more.map((app) => <div key={app} className="apps-row">
          <span className="apps-tile"><AgentIcon kind={app} px={22} /></span>
          <span className="apps-main"><b>{APP_NAMES[app]}</b><small>{disconnected.has(app) ? "Disconnected" : "Not connected yet"}</small></span>
          <Link href={`/connect?app=${app}`} className="apps-text-btn">{disconnected.has(app) ? "Connect again" : "Connect"}</Link>
        </div>)}
        {groups.filter((group) => !group.connected.length && !AGENT_CONNECT_APPS.some((app) => app === group.key)).map((group) => <Link key={group.key} href={`/space/agents/${group.key}`} className="apps-row">
          <span className="apps-tile"><AgentIcon kind={group.kind} px={22} /></span>
          <span className="apps-main"><b>{group.name}</b><small>Disconnected</small></span>
          <Chev />
        </Link>)}
        {unsupported.map((name) => <div key={name} className="apps-row">
          <span className="apps-tile apps-tile-off">{name.slice(0, 2)}</span>
          <span className="apps-main"><b>{name}</b><small>Not supported yet</small></span>
          <a href={notify(name)} className="apps-text-btn">Notify me</a>
        </div>)}
        <Link href="/connect" className="apps-row apps-row-more">
          <span className="apps-plus"><Icon name="plus" size={18} strokeWidth={2} /></span>
          <span className="apps-main"><b>Another app</b></span>
          <Chev />
        </Link>
      </div>
    </section>

    <details className="apps-rules">
      <summary>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        <span className="apps-main"><b>How apps read and save</b>They never save passwords, health details or account numbers.</span>
        <Chev />
      </summary>
      <div className="apps-rules-body">{RULES_SUMMARY.map((rule) => <p key={rule}>{rule}</p>)}</div>
    </details>
  </div>;
}
