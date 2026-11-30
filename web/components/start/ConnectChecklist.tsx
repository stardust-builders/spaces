"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP_NAMES, type ConnectApp } from "../../../src/connect-apps";
import { FIRST_CHAT_PROMPT, MCP_URL } from "@/lib/config";
import { CLAUDE_ACCOUNT_NOTE, CLAUDE_CODE_SETUP_COMMAND, CHAT_LINKS } from "@/lib/connect";
import { ConnectSteps } from "@/lib/connect-steps";
import { BrandLogo, isBrandApp, SpacesMark } from "@/components/Brand";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, CopyField, useToast } from "@/components/ui/client";

const MARKS: Partial<Record<ConnectApp, string>> = { instinct: "plug", other: "plug" };
const AGAIN_KEY = "spaces.reconnect";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
type Haul = { total: number; byApp: Partial<Record<ConnectApp, number>> };
const andList = (names: string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** ChatGPT only uses an app in a chat when it's mentioned or picked from +. */
const firstChat = (app: ConnectApp) => (app === "chatgpt" ? "@Spaces " : "") + FIRST_CHAT_PROMPT;
const CHAT_HINT: Partial<Record<ConnectApp, string>> = {
  claude: "No Spaces in the chat? Turn it on from the + menu, under Connectors.",
  chatgpt: "The message starts with @Spaces so ChatGPT uses it. If it doesn't, pick Spaces from the + menu.",
};

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">
    {isBrandApp(app) ? <BrandLogo app={app} size={18} /> : <M id={MARKS[app] ?? "plug"} size={18} />}
  </span>;
}

/** After an app connects: the one thing left is a first chat, which the agent can do on its own. */
function FirstChat({ app }: { app: ConnectApp }) {
  const name = APP_NAMES[app];
  const chat = Object.hasOwn(CHAT_LINKS, app) ? CHAT_LINKS[app as keyof typeof CHAT_LINKS] : undefined;
  return <div className="connect-row-body connect-first-chat">
    <p><b>Next: paste this into a new {name} chat.</b> {name} checks your space, learns to use Spaces every time,
      and offers to bring in what it already knows about you. You approve what it saves.</p>
    <div className="connect-first-actions">
      <CopyButton text={firstChat(app)} label="Copy message" copiedLabel="Copied. Paste it in a new chat" className="btn btn-primary" />
      {chat && <a className="btn btn-secondary" href={chat} target="_blank" rel="noopener noreferrer">Open {name}<Icon name="external" size={15} /></a>}
    </div>
    <details className="connect-first-text"><summary>See the message</summary><pre tabIndex={0}>{firstChat(app)}</pre></details>
    {CHAT_HINT[app] && <small>{CHAT_HINT[app]}</small>}
  </div>;
}

/**
 * The connect screen. Chat apps can't add Spaces from a conversation, so each app gets its own row with the steps to
 * add it in that app's settings. The row ticks as the app connects and then offers a first-chat message to paste.
 * Signup shows the apps the person picked with progress; from inside the space it lists every supported app.
 */
export function ConnectChecklist({ apps, other, connected: initial, fromAgents, focus }: {
  apps: readonly ConnectApp[]; other: string[]; connected: ConnectApp[]; fromAgents: boolean; focus?: ConnectApp;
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
  // One row open at a time: the app asked for (?app=), else the first one still to connect.
  const [open, setOpen] = useState<ConnectApp | null>(() => focus && apps.includes(focus) ? focus : remaining[0] ?? null);

  const againRef = useRef(again);
  againRef.current = again;
  const saveAgainRef = useRef(saveAgain);
  saveAgainRef.current = saveAgain;

  // An app that connects while this page is open: open its row on the first-chat step.
  const seen = useRef(new Set(live));
  useEffect(() => {
    const fresh = live.find((a) => !seen.current.has(a) && apps.includes(a));
    live.forEach((a) => seen.current.add(a));
    if (fresh) setOpen(fresh);
  }, [live.join(","), apps]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll every connected app; each row ticks on its own.
  useEffect(() => {
    if (complete && !Object.keys(again).length) return;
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
            setOpen(app);
          }
        }
      } catch { /* keep watching through brief network drops */ }
      if (!abort.signal.aborted) timer = setTimeout(check, document.hidden ? 6000 : 2000);
    }
    timer = setTimeout(check, 1500);
    return () => { abort.abort(); clearTimeout(timer); };
  }, [complete, again]);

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
        : <>Two steps for each app: add Spaces in the app&apos;s settings, then paste one message into a new chat.
          {fromAgents ? " Apps tick off here when they connect." : " Each app ticks off here when it connects."}</>}</p>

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
          const isOpen = open === app;
          const toggle = () => setOpen(isOpen ? null : app);
          const body = `connect-${app}`;
          return <li key={app} className={`connect-row ${done ? "is-on" : "is-waiting"}${isOpen ? " is-open" : ""}`}>
            <div className="connect-row-head">
              <span className="checklist-tile"><AppMark app={app} /></span>
              <span className="grow">
                <b>{APP_NAMES[app]}</b>
                {app === "claude" && !done && <small>{CLAUDE_ACCOUNT_NOTE}</small>}
                {done ? <small className="is-on">Connected{haul?.byApp[app] ? <>
                  <span className="checklist-sep" aria-hidden="true">·</span>{plural(haul.byApp[app]!, "note")}</> : null}
                  <span className="checklist-sep" aria-hidden="true">·</span>
                  <button type="button" className="checklist-link" onClick={() => { saveAgain({ ...again, [app]: Date.now() }); setOpen(app); }}>Reconnect</button></small>
                  : isOpen ? <small><span className="checklist-spin" aria-hidden="true" />Waiting for {APP_NAMES[app]} to connect</small>
                  : <small>Not connected</small>}
              </span>
              {done
                ? <button type="button" className="btn btn-secondary btn-sm connect-row-toggle" aria-expanded={isOpen} aria-controls={body} onClick={toggle}>
                  {isOpen ? "Hide" : "First chat"}<Icon name="chevronDown" size={14} /></button>
                : <button type="button" className={`btn ${isOpen ? "btn-secondary" : "btn-primary"} btn-sm connect-row-toggle`} aria-expanded={isOpen} aria-controls={body}
                  aria-label={`${isOpen ? "Hide steps for" : "Add Spaces to"} ${APP_NAMES[app]}`} onClick={toggle}>
                  {isOpen ? "Hide" : "Add Spaces"}<Icon name="chevronDown" size={14} /></button>}
            </div>
            {isOpen && <div id={body}>
              {done ? <FirstChat app={app} /> : <div className="connect-row-body"><ConnectSteps app={app} fallbackId={`${app}-fallback`} /></div>}
            </div>}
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
          <div className="manual-field is-wrap"><span>Claude Code: run this in your terminal. It adds Spaces and finishes setup in one session.</span>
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
