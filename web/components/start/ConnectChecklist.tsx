"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { GROK_PROMPT, MCP_URL } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_CODE_SETUP_COMMAND, CLAUDE_LINK, CHAT_LINKS } from "@/lib/connect";
import { BrandLogo, isBrandApp, SpacesMark } from "@/components/Brand";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, CopyField, useToast } from "@/components/ui/client";

const MARKS: Partial<Record<ConnectApp, string>> = { instinct: "plug", other: "plug" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
type Haul = { total: number; byApp: Partial<Record<ConnectApp, number>> };
const andList = (names: string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">
    {isBrandApp(app) ? <BrandLogo app={app} size={18} /> : <M id={MARKS[app] ?? "plug"} size={18} />}
  </span>;
}

/** One clear action per app. Each does what that app allows: Claude has a pre-filled add link, ChatGPT needs the link
 *  pasted into its app form, and Grok can add Spaces itself from a chat message. */
function HowTo({ app, from }: { app: ConnectApp; from: string }) {
  const toast = useToast();
  const steps = <Link className="connect-row-more" href={`/start?step=2&app=${app}${from}`}>Step by step</Link>;
  const open = (href: string, label: string, onClick?: () => void) => <a className="btn btn-primary" href={href} target="_blank"
    rel="noopener noreferrer" onClick={onClick}>{label}<Icon name="external" size={15} /></a>;
  if (app === "claude") return <div className="connect-howto">
    <p>Opens Claude with Spaces filled in. Choose <b>Add</b>, then <b>Connect</b>, and sign in.</p>
    <div className="connect-howto-actions">{open(CLAUDE_LINK, "Add to Claude")}{steps}</div>
  </div>;
  if (app === "chatgpt") return <div className="connect-howto">
    <p>Copies the Spaces link and opens ChatGPT. Choose <b>+</b>, paste the link, set authentication to <b>OAuth</b>, then <b>Create</b> and sign in.</p>
    <div className="connect-howto-actions">{open(CHATGPT_LINK, "Add to ChatGPT", () => {
      navigator.clipboard?.writeText(MCP_URL).then(() => toast("Spaces link copied. Paste it in ChatGPT."), () => {});
    })}{steps}</div>
  </div>;
  if (app === "grok") return <div className="connect-howto">
    <p>Paste this message into a Grok chat. Grok adds Spaces, also for your other Grok agents, and asks you to sign in.</p>
    <div className="connect-howto-actions">
      <CopyButton text={GROK_PROMPT} label="Copy message" copiedLabel="Copied. Paste it in Grok" className="btn btn-primary" />
      <a className="btn btn-secondary" href={CHAT_LINKS.grok} target="_blank" rel="noopener noreferrer">Open Grok<Icon name="external" size={15} /></a>
      {steps}
    </div>
  </div>;
  return <div className="connect-howto"><p>Add a server named Spaces with the link below, then sign in.</p><div className="connect-howto-actions">{steps}</div></div>;
}

/**
 * The connect screen: one row per app, each with that app's own way to add Spaces (no universal prompt). Rows tick as
 * apps connect; after that the server's MCP instructions teach the app to use Spaces and offer the one-time import.
 * Signup shows the apps the person picked with progress; from inside the space it lists every supported app.
 */
export function ConnectChecklist({ apps, other, connected: initial, fromAgents, focus }: {
  apps: readonly ConnectApp[]; other: string[]; connected: ConnectApp[]; fromAgents: boolean; focus?: ConnectApp;
}) {
  const router = useRouter();
  const toast = useToast();
  const [live, setLive] = useState(initial);
  const [haul, setHaul] = useState<Haul | null>(null);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const on = apps.filter((a) => live.includes(a));
  const remaining = apps.filter((a) => !live.includes(a));
  const complete = apps.length > 0 && remaining.length === 0;
  const any = on.length > 0 || (apps.length === 0 && live.length > 0);
  const from = fromAgents ? "&from=agents" : "";

  // Apps that connected while this page was open get a one-line "what now".
  const seen = useRef(new Set(live));
  const [fresh, setFresh] = useState<ConnectApp[]>([]);
  useEffect(() => {
    const now = live.filter((a) => !seen.current.has(a));
    live.forEach((a) => seen.current.add(a));
    if (now.length) setFresh((was) => [...was, ...now]);
  }, [live.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  // ?app= (from a blind-spot link): bring that app's row into view.
  useEffect(() => { if (focus) document.getElementById(`connect-${focus}`)?.scrollIntoView({ block: "center" }); }, [focus]);

  // Poll every connected app; each row ticks on its own.
  useEffect(() => {
    if (complete) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const r = await fetch("/api/onboard/connection?app=all", { signal: abort.signal, cache: "no-store" });
        if (r.ok && !abort.signal.aborted) {
          const { apps: now } = await r.json() as { apps: ConnectApp[] };
          setLive((was) => now.length === was.length && now.every((a) => was.includes(a)) ? was : now);
        }
      } catch { /* keep watching through brief network drops */ }
      if (!abort.signal.aborted) timer = setTimeout(check, document.hidden ? 6000 : 2000);
    }
    timer = setTimeout(check, 1500);
    return () => { abort.abort(); clearTimeout(timer); };
  }, [complete]);

  // What the connected apps have brought so far. Keeps polling after every app connects: imports land a little later.
  useEffect(() => {
    const abort = new AbortController();
    const stop = Date.now() + 20 * 60_000;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const r = await fetch("/api/onboard/haul", { signal: abort.signal, cache: "no-store" });
        if (r.ok && !abort.signal.aborted) {
          const next = await r.json() as Haul;
          setHaul((was) => was && JSON.stringify(was) === JSON.stringify(next) ? was : next);
        }
      } catch { /* try again on the next tick */ }
      if (!abort.signal.aborted && Date.now() < stop) timer = setTimeout(check, document.hidden ? 8000 : 2500);
    }
    check();
    return () => { abort.abort(); clearTimeout(timer); };
  }, []);
  const total = haul?.total ?? 0;

  async function finish() {
    // Opened from inside the space: nothing to finish, setup was done at signup.
    if (fromAgents) { router.push("/space/agents"); return; }
    if (!complete && !confirm) { setConfirm(true); return; }
    setPending(true);
    try {
      const r = await fetch("/api/onboard/progress", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: complete ? "done" : "skip" }) });
      if (!r.ok) throw new Error();
      window.location.assign("/space");
    } catch {
      setPending(false);
      toast("We couldn't save that. Try again.", true);
    }
  }

  const title = fromAgents ? "Connect an agent" : complete ? total ? "Your space is ready" : "You're set!" : "Connect your agents";
  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      {fromAgents && <Link className="wizard-skip-link" href="/space/agents">Cancel</Link>}
    </header>
    <main className="invite-card wizard-card checklist" id="main">
      <h1>{title}</h1>
      <p className="invite-intro">{!fromAgents && complete
        ? total ? `Your apps brought ${plural(total, "note")} about you. Every app you picked can now read and add to them.`
          : "Every app you picked can now save to and read from the same space."
        : "Add Spaces to each AI app you use, so they all share one memory. Each app ticks off here when it connects."}</p>

      {!fromAgents && <>
        <div className="wizard-count">
          <b role="status">{on.length} of {apps.length} connected</b>
          <Link className="btn btn-ghost" href="/start?step=1">Change apps</Link>
        </div>
        <div className="wizard-bar" aria-hidden="true"><i style={{ width: `${apps.length ? Math.round((on.length / apps.length) * 100) : 0}%` }} /></div>
      </>}

      <ul className="wizard-checklist checklist-apps">
        {apps.map((app) => {
          const done = live.includes(app);
          return <li key={app} id={`connect-${app}`} className={`connect-row ${done ? "is-on" : "is-waiting"}${focus === app && !done ? " is-focus" : ""}`}>
            <div className="connect-row-head">
              <span className="checklist-tile"><AppMark app={app} /></span>
              <span className="grow">
                <b>{APP_NAMES[app]}</b>
                {done ? <small className="is-on">Connected{haul?.byApp[app] ? <>
                  <span className="checklist-sep" aria-hidden="true">·</span>{plural(haul.byApp[app]!, "note")}</> : null}</small> : null}
              </span>
              {done && <span className="checklist-check" role="img" aria-label="Connected"><Icon name="check" size={16} /></span>}
            </div>
            {done
              ? fresh.includes(app) && <p className="connect-row-next">Start a new {APP_NAMES[app]} chat. It offers once to bring in what it already knows about you.</p>
              : <HowTo app={app} from={from} />}
          </li>;
        })}
        {other.map((name) => <li key={name} className="connect-row">
          <div className="connect-row-head">
            <span className="checklist-tile"><AppMark app="other" /></span><span className="grow"><b>{name}</b></span><small className="wizard-unsupported">Not supported yet</small>
          </div>
        </li>)}
      </ul>

      <details className="connect-more">
        <summary>Claude Code or another app<Icon name="chevronDown" size={14} /></summary>
        <div className="manual-form">
          <div className="manual-field is-wrap"><span>Claude Code: if you sign in with your Claude account, it already has Spaces once Claude does. Otherwise, run this in your terminal.</span>
            <CopyField text={CLAUDE_CODE_SETUP_COMMAND} ariaLabel="Copy Claude Code command" /></div>
          <div className="manual-field"><span>Any app that supports MCP: add a server named Spaces with this URL, then sign in.</span>
            <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" /></div>
        </div>
      </details>

      {confirm && !complete ? <div className="wizard-skip" role="alert">
        <p><b>{andList(remaining.map((a) => APP_NAMES[a]))} will be {remaining.length === 1 ? "a blind spot" : "blind spots"}.</b>{" "}
          What {remaining.length === 1 ? "it learns" : "they learn"} won&apos;t reach your other agents. You can connect {remaining.length === 1 ? "it" : "them"} later from Agents.</p>
        <div className="wizard-actions">
          <button className="btn btn-primary" type="button" disabled={pending} onClick={finish}>Open my space anyway</button>
          <button className="btn btn-secondary" type="button" disabled={pending} onClick={() => setConfirm(false)}>Keep connecting</button>
        </div>
      </div> : <div className="wizard-actions wizard-continue">
        <button className="btn btn-primary btn-lg" type="button" disabled={pending || (!any && !fromAgents)} onClick={finish}>{fromAgents ? "Done" : "Open my space"}</button>
        {!any && !fromAgents && <small>Connect at least one app to continue.</small>}
      </div>}
    </main>
    <Link className="btn btn-ghost wizard-help" href="/docs">Need help?</Link>
  </div>;
}
