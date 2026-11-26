"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { SETUP_PROMPT } from "@/lib/config";
import { CHAT_LINKS, CLAUDE_CODE_SETUP_COMMAND } from "@/lib/connect";
import { BrandLogo, isBrandApp, SpacesMark } from "@/components/Brand";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, useToast } from "@/components/ui/client";
import { OnboardPill } from "@/components/space/HomeClient";
import { IMPORT_ASK } from "../../../src/rules";

const MARKS: Partial<Record<ConnectApp, string>> = { "claude-code": "claudecode", instinct: "plug", other: "plug" };
const AGAIN_KEY = "spaces.reconnect";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
type Haul = { total: number; byApp: Partial<Record<ConnectApp, number>> };
const andList = (names: string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">
    {isBrandApp(app) ? <BrandLogo app={app} size={18} /> : <M id={MARKS[app] ?? "plug"} size={18} />}
  </span>;
}

/**
 * The center of onboarding: the same setup prompt goes into every app the person picked, and each row ticks
 * as that app's agent connects. Finishing needs at least one connection; leaving apps unconnected asks first.
 */
export function ConnectChecklist({ apps, other, connected: initial, fromAgents }: {
  apps: ConnectApp[]; other: string[]; connected: ConnectApp[]; fromAgents: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [connected, setLive] = useState(initial);
  // Reconnect: an app the person is connecting again counts as waiting until it calls Spaces after `again[app]`.
  const [again, setAgain] = useState<Partial<Record<ConnectApp, number>>>({});
  useEffect(() => { try { setAgain(JSON.parse(localStorage.getItem(AGAIN_KEY) ?? "{}")); } catch { /* none saved */ } }, []);
  const saveAgain = (next: Partial<Record<ConnectApp, number>>) => {
    setAgain(next);
    try { localStorage.setItem(AGAIN_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const live = connected.filter((a) => !again[a]);
  const [haul, setHaul] = useState<Haul | null>(null);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const on = apps.filter((a) => live.includes(a));
  const remaining = apps.filter((a) => !live.includes(a));
  const complete = apps.length > 0 && remaining.length === 0;
  const any = on.length > 0 || (apps.length === 0 && live.length > 0);
  const from = fromAgents ? "&from=agents" : "";

  const againRef = useRef(again);
  againRef.current = again;
  const saveAgainRef = useRef(saveAgain);
  saveAgainRef.current = saveAgain;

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
        for (const [app, since] of Object.entries(againRef.current) as [ConnectApp, number][]) {
          const q = await fetch(`/api/onboard/connection?app=${app}&since=${encodeURIComponent(new Date(since).toISOString())}`, { signal: abort.signal, cache: "no-store" });
          if (q.ok && !abort.signal.aborted && (await q.json() as { connected: boolean }).connected) {
            const { [app]: _done, ...rest } = againRef.current;
            saveAgainRef.current(rest);
          }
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
      if (fromAgents) router.push("/space/agents"); else window.location.assign("/space");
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
      <p className="invite-intro">{fromAgents
        ? <>Paste this prompt into the app you want to add. For an app that&apos;s already connected, start a new chat and say “{IMPORT_ASK}”</>
        : complete
        ? total ? `Your apps brought ${plural(total, "note")} about you. Every app you picked can now read and add to them.`
          : "Every app you picked can now save to and read from the same space."
        : "Paste this prompt into each app below. The agent adds Spaces and sets itself up, and the app checks off here."}</p>

      {(fromAgents || !complete) && <section className="setup-prompt" aria-label="Setup prompt">
        <pre tabIndex={0}>{SETUP_PROMPT}</pre>
        <div className="setup-prompt-copy"><OnboardPill size="lg" label="Copy prompt" copiedLabel="Copied" /></div>
      </section>}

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
          const chat = Object.hasOwn(CHAT_LINKS, app) ? CHAT_LINKS[app as keyof typeof CHAT_LINKS] : undefined;
          const cmd = !done && app === "claude-code";
          return <li key={app} className={done ? "is-on" : "is-waiting"}>
            <span className="checklist-tile"><AppMark app={app} /></span>
            <span className="grow">
              <b>{APP_NAMES[app]}</b>
              {done ? <small className="is-on">Connected{haul?.byApp[app] ? <>
                <span className="checklist-sep" aria-hidden="true">·</span>{plural(haul.byApp[app]!, "note")}</> : null}
                <span className="checklist-sep" aria-hidden="true">·</span>
                <button type="button" className="checklist-link" onClick={() => saveAgain({ ...again, [app]: Date.now() })}>Reconnect</button></small>
                : <small>{fromAgents ? "Not connected" : <><span className="checklist-spin" aria-hidden="true" />Waiting</>}
                  <span className="checklist-sep" aria-hidden="true">·</span>
                  <Link href={`/start?step=2&app=${app}${from}`}>Manual setup</Link></small>}
            </span>
            {done && <span className="checklist-check" role="img" aria-label="Connected"><Icon name="check" size={16} /></span>}
            {!done && chat && <a className="btn btn-secondary btn-sm" href={chat} target="_blank" rel="noopener noreferrer"
              aria-label={`Open ${APP_NAMES[app]}`}>Open<Icon name="external" size={14} /></a>}
            {cmd && <CopyButton text={CLAUDE_CODE_SETUP_COMMAND} label="Copy command" className="btn btn-secondary btn-sm checklist-cc-copy" ariaLabel="Copy a terminal command that adds Spaces and starts Claude Code with the setup prompt" />}
          </li>;
        })}
        {other.map((name) => <li key={name}>
          <AppMark app="other" /><span className="grow"><b>{name}</b></span><small className="wizard-unsupported">Not supported yet</small>
        </li>)}
      </ul>

      {confirm && !complete ? <div className="wizard-skip" role="alert">
        <p><b>{andList(remaining.map((a) => APP_NAMES[a]))} will be {remaining.length === 1 ? "a blind spot" : "blind spots"}.</b>{" "}
          What {remaining.length === 1 ? "it learns" : "they learn"} won&apos;t reach your other agents. You can connect {remaining.length === 1 ? "it" : "them"} later from Agents.</p>
        <div className="wizard-actions">
          <button className="btn btn-primary" type="button" disabled={pending} onClick={finish}>{fromAgents ? "Done" : "Open my space"} anyway</button>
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
