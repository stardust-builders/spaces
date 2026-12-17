"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAMES, matchApp, type ConnectApp } from "../../../src/connect-apps";

import { ConnectSteps, MuseTestStep } from "@/lib/connect-steps";
import { GROK_PROMPT, MCP_URL, MUSE_INSTRUCTION, SPACE_INSTRUCTION } from "@/lib/config";
import { CHAT_LINKS, CLAUDE_CODE_SETUP_COMMAND, GROK_BUILD_LINK } from "@/lib/connect";
import { FIRST_IMPORT, FIRST_RECALL } from "@/lib/import-prompt";
import { BrandLogo, isBrandApp, SpacesMark } from "@/components/Brand";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, CopyField, useToast } from "@/components/ui/client";
import { isListedApp, ListedAppSetup, type ListedApp } from "./ListedAppSetup";

const MARKS: Partial<Record<ConnectApp, string>> = { instinct: "plug", other: "plug" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
type Haul = { total: number; byApp: Partial<Record<ConnectApp, number>> };

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">
    {isBrandApp(app) ? <BrandLogo app={app} size={18} /> : <M id={MARKS[app] ?? "plug"} size={18} />}
  </span>;
}

function Step({ title, children }: { title: string; children?: ReactNode }) {
  return <li><b className="manual-step-title">{title}</b>{children}</li>;
}

const ext = (href: string, label: string, primary = true, onClick?: () => void) => <a className={`btn ${primary ? "btn-primary" : "btn-secondary"} connect-open`}
  href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>{label}<Icon name="external" size={15} /></a>;

/** The extra steps after connecting (custom instruction, import). Closed by default so the panel shows only the 2–3
 *  steps needed to connect. */
function OptionalSteps({ children }: { children: ReactNode }) {
  return <details className="connect-optional">
    <summary>Optional<Icon name="chevronDown" size={14} /></summary>
    <ol className="manual-steps">{children}</ol>
  </details>;
}

/**
 * What "Connect" opens for each app: that app's own way to add Spaces, for a phone or a computer.
 * Claude and ChatGPT use ListedAppSetup for their directory listings.
 * - Grok: the main Grok adds Spaces itself from a chat message, on any device, also for the person's other Grok agents.
 * Every app hands off to Spaces sign-in, then offers the custom instruction and the import prompt.
 */
function ConnectPanel({ app, email, connected, imported }: { app: ConnectApp; email?: string | null; connected: boolean; imported: boolean }) {
  const name = APP_NAMES[app];

  // Auth: every app hands off to the Spaces sign-in page. Accounts match by email, so it must be this account's email.
  const signIn = (lead: ReactNode) => <Step title="Sign in to Spaces">
    <p>{lead} A Spaces sign-in page opens. Sign in with {email ? <b>{email}</b> : "the email you use for Spaces"} and approve access if asked.</p>
  </Step>;
  // Custom instruction: the line that makes the app check and save to Spaces in every chat.
  const instructionText = app === "muse" ? MUSE_INSTRUCTION : SPACE_INSTRUCTION;
  const instruction = <Step title={`Tell ${name} to use Spaces`}>
    {app === "muse" ? <p>Send this in a Muse chat to ask Muse to use Spaces in future chats.</p>
      : <p>{app === "grok" ? "In Grok, open Settings → Customize → Custom Instructions." : "In the app’s settings, find custom instructions."} Add this line to your existing instructions.</p>}
    <blockquote className="connect-quote">{instructionText}</blockquote>
    <CopyButton text={instructionText} label="Copy line" copiedLabel="Copied" className="btn btn-secondary connect-open" ariaLabel="Copy custom instruction" />
  </Step>;

  const importStep = <Step title="Bring your context into Spaces">
    <p>Paste this in a {name} chat where you’ve worked on something. If asked, enable Spaces in that chat.</p>
    <CopyButton text={FIRST_IMPORT} label="Copy import prompt" className="btn btn-primary connect-open" />
    <details className="connect-prompt-preview"><summary>Read the prompt</summary><p>{FIRST_IMPORT}</p></details>
  </Step>;
  if (app === "gemini") return <div className="connect-panel">
    {connected ? <p>In a Gemini chat, type <b>@</b>, select Spaces, and ask “What’s saved in my space?” Gemini asks for confirmation before saving by default.</p>
      : <ConnectSteps app={app} />}
  </div>;

  if (app === "muse" && !connected) return <div className="connect-panel">
    <ConnectSteps app={app} />
    <p className="wizard-wait"><span aria-hidden="true" />Waiting for Muse to connect…</p>
  </div>;

  if (connected) return <div className="connect-panel">
    {app === "muse" && !imported && <ol className="manual-steps"><MuseTestStep /></ol>}
    {imported && <ol className="manual-steps">
      <Step title="Try it in a fresh chat">
        <p>Ask any connected app for a suggestion based on what you’ve saved.</p>
        <CopyButton text={FIRST_RECALL} label="Copy question" className="btn btn-secondary connect-open" />
      </Step>
    </ol>}
    <OptionalSteps>{instruction}{importStep}</OptionalSteps>
  </div>;

  if (app === "grok") return <div className="connect-panel">
    <ol className="manual-steps">
      <Step title="Copy this message"><CopyButton text={GROK_PROMPT} label="Copy message" copiedLabel="Copied" className="btn btn-primary connect-open" /></Step>
      <Step title="Send it to the main Grok">{ext(CHAT_LINKS.grok, "Open Grok", false)}
        <p>Start a new chat with Grok itself, not one of your custom agents. Grok adds Spaces for itself and your other Grok agents.</p></Step>
      {signIn(<>Grok replies with a sign-in link. Open it.</>)}
    </ol>
    <small className="connect-panel-fallback">Also works in Grok Bot and the Grok Build CLI.</small>
    <a className="btn btn-secondary btn-sm connect-open" href={GROK_BUILD_LINK}>Add to the Grok Build editor</a>
    <OptionalSteps>{instruction}{importStep}</OptionalSteps>
    <small className="connect-panel-fallback">If Grok can&apos;t add it from the chat, add a custom connector at grok.com/connectors with this link: <code>{MCP_URL}</code></small>
  </div>;

  return <div className="connect-panel">
    <p>Add a server named Spaces with this link, then sign in.</p>
    <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" />
    <OptionalSteps>{instruction}{importStep}</OptionalSteps>
  </div>;
}

/**
 * The connect screen: one row per app, each with that app's own way to add Spaces (no universal prompt). Rows tick as
 * apps connect. The guide stays available so setup and import can be resumed after leaving the page.
 * Signup shows the apps the person picked with progress; from inside the space it lists every supported app.
 */
export function ConnectChecklist({ apps, other, connected: initial, fromAgents, focus, email }: {
  apps: readonly ConnectApp[]; other: string[]; connected: ConnectApp[]; fromAgents: boolean; focus?: ConnectApp; email?: string | null;
}) {
  const toast = useToast();
  const [live, setLive] = useState(initial);
  const [haul, setHaul] = useState<Haul | null>(null);
  const [pending, setPending] = useState(false);
  const focused = fromAgents && (isListedApp(focus) || focus === "muse") ? focus : undefined;
  const visible = focused ? [focused] : apps;
  const connectedCount = visible.filter((app) => live.includes(app)).length;
  const complete = visible.length > 0 && connectedCount === visible.length;
  const needsChatGPT = visible.includes("chatgpt") && !live.includes("chatgpt");
  const [started, setStarted] = useState<ListedApp[]>([]);
  const [checking, setChecking] = useState<ListedApp | null>(null);
  const [feedback, setFeedback] = useState<Partial<Record<ListedApp, string>>>({});
  const checkRef = useRef<(app: ListedApp) => Promise<ConnectApp[] | null>>(async () => null);
  const [open, setOpen] = useState<ConnectApp | null>(() =>
    focus && apps.includes(focus) ? focus : fromAgents ? null : apps.find((app) => !initial.includes(app)) ?? null);

  useEffect(() => {
    if (focus && !focused) document.getElementById(`connect-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus, focused]);

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let inFlight: Promise<ConnectApp[] | null> | undefined;
    let lastAuthorizationCheck = 0;

    function check(verify = false): Promise<ConnectApp[] | null> {
      if (abort.signal.aborted) return Promise.resolve(null);
      if (inFlight) return inFlight;
      clearTimeout(timer);
      if (verify) lastAuthorizationCheck = Date.now();
      inFlight = (async () => {
        try {
          const response = await fetch("/api/onboard/connection?app=all", {
            method: verify ? "POST" : "GET", signal: abort.signal, cache: "no-store",
          });
          if (!response.ok) return null;
          const { apps } = await response.json() as { apps: ConnectApp[] };
          if (abort.signal.aborted) return null;
          setLive((was) => apps.length === was.length && apps.every((app) => was.includes(app)) ? was : apps);
          return apps;
        } catch {
          return null;
        } finally {
          inFlight = undefined;
          if (!abort.signal.aborted && !document.hidden && !complete) timer = setTimeout(poll, 2500);
        }
      })();
      return inFlight;
    }

    const poll = () => {
      if (document.hidden) return;
      const verify = needsChatGPT && (!lastAuthorizationCheck ||
        (started.includes("chatgpt") && Date.now() - lastAuthorizationCheck >= 10_000));
      void check(verify);
    };
    const onReturn = () => {
      if (!document.hidden) {
        void check(needsChatGPT && Date.now() - lastAuthorizationCheck >= 2000);
      }
    };
    checkRef.current = async (app) => {
      if (inFlight) await inFlight;
      return check(app === "chatgpt");
    };
    timer = setTimeout(poll, 1000);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      abort.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [complete, needsChatGPT, started]);

  async function checkConnection(app: ListedApp) {
    setChecking(app);
    setFeedback((was) => ({ ...was, [app]: undefined }));
    const current = await checkRef.current(app);
    setChecking((was) => was === app ? null : was);
    if (!current?.includes(app)) setFeedback((was) => ({
      ...was,
      [app]: current ? "Still waiting. Try Spaces in a new chat, then check again." : "Couldn’t check. Try again in a moment.",
    }));
  }

  const hasConnection = visible.some((app) => !isListedApp(app) && live.includes(app));
  // What the connected apps have brought so far. Keeps polling after every app connects: imports land a little later.
  useEffect(() => {
    if (!hasConnection) return;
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
      if (!abort.signal.aborted && Date.now() < stop) timer = setTimeout(check, document.hidden ? 30000 : 6000);
    }
    check();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [hasConnection]);
  const canFinish = live.length > 0;

  async function finish() {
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

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href={fromAgents ? "/space" : "/"}><SpacesMark size={22} /><span>Spaces</span></Link>
      {fromAgents && <Link className="wizard-skip-link" href="/space/agents">Back to Apps</Link>}
    </header>
    <main className="invite-card wizard-card checklist" id="main">
      <h1>{focused ? `Set up ${APP_NAMES[focused]}` : fromAgents ? "Connect an app" : "Connect your apps"}</h1>
      {!focused && <p className="invite-intro">Connect the AI apps you use so they can share your memory.</p>}

      {!fromAgents && <>
        <div className="wizard-count">
          <b>{connectedCount} of {apps.length} connected</b>
          <Link className="btn btn-ghost" href="/start?step=1">Change apps</Link>
        </div>
        <div className="wizard-bar" aria-hidden="true"><i style={{ width: `${apps.length ? Math.round(connectedCount / apps.length * 100) : 0}%` }} /></div>
      </>}

      <ul className="wizard-checklist checklist-apps">
        {visible.map((app) => {
          const done = live.includes(app);
          if (isListedApp(app)) {
            const handoff = started.includes(app);
            const expanded = focused === app || open === app;
            const name = APP_NAMES[app];
            return <li key={app} id={`connect-${app}`} className={`connect-row${done ? " is-on" : ""}`}>
              <div className="connect-row-head">
                <span className="checklist-tile"><AppMark app={app} /></span>
                <span className="grow">
                  {!focused && <b>{name}</b>}
                  <small role="status" className={done ? "is-on" : undefined}>
                    {done && <Icon name="check" size={14} />}
                    {done ? "Connected" : handoff ? "Setup started" : "Not connected"}
                  </small>
                </span>
                {!focused && <button type="button" className="btn btn-secondary btn-sm connect-row-toggle"
                  aria-expanded={expanded} aria-controls={`connect-${app}-panel`}
                  aria-label={`${done ? "Use Spaces in" : "Set up"} ${name}`}
                  onClick={() => setOpen(expanded ? null : app)}>
                  {done ? "Use Spaces" : "Set up"}<Icon name="chevronDown" size={14} />
                </button>}
              </div>
              {expanded && <ListedAppSetup app={app} connected={done} started={handoff} checking={checking === app}
                message={feedback[app]} email={email} onOpen={() => {
                  setStarted((was) => was.includes(app) ? was : [...was, app]);
                  setFeedback((was) => ({ ...was, [app]: undefined }));
                }} onCheck={() => void checkConnection(app)} />}
            </li>;
          }
          const expanded = focused === app || open === app;
          return <li key={app} id={`connect-${app}`} className={`connect-row ${done ? "is-on" : "is-waiting"}${focus === app && !done ? " is-focus" : ""}`}>
            <div className="connect-row-head">
              <span className="checklist-tile"><AppMark app={app} /></span>
              <span className="grow">
                {!focused && <b>{APP_NAMES[app]}</b>}
                {done ? <small role={app === "muse" ? "status" : undefined} className="is-on">Connected{haul?.byApp[app] ? <>
                  <span className="checklist-sep" aria-hidden="true">·</span>{plural(haul.byApp[app]!, "note")}</> : null}</small> : focused && <small>Not connected</small>}
              </span>
              {!focused && <button type="button" className={`btn ${open === app || done ? "btn-secondary" : "btn-primary"} btn-sm connect-row-toggle`}
                aria-expanded={expanded} aria-controls={`connect-${app}-panel`} aria-label={`${done ? "Next steps for" : "Connect"} ${APP_NAMES[app]}`}
                onClick={() => setOpen(expanded ? null : app)}>{done ? "Next steps" : "Connect"}<Icon name="chevronDown" size={14} /></button>}
            </div>
            {expanded && <div id={`connect-${app}-panel`}><ConnectPanel app={app} email={email} connected={done} imported={!!haul?.byApp[app]} /></div>}
          </li>;
        })}
        {!focused && other.filter((name) => !fromAgents || matchApp(name) !== "gemini").map((name) => <li key={name} className="connect-row">
          <div className="connect-row-head">
            <span className="checklist-tile"><AppMark app="other" /></span><span className="grow"><b>{name}</b></span>{matchApp(name) === "gemini" ? <Link className="btn btn-secondary btn-sm" href="/connect?app=gemini">Connect separately</Link> : <small className="wizard-unsupported">Not supported yet</small>}
          </div>
        </li>)}
      </ul>

      {!fromAgents && <div className="wizard-actions wizard-continue">
        <button className="btn btn-primary btn-lg" type="button" disabled={pending || !canFinish} onClick={finish}>Open my space</button>
        {!canFinish ? <small>Connect one app to open your space.</small>
          : !complete && <small>You can connect more apps later.</small>}
      </div>}

      {!focused && <details className="connect-more">
        <summary>Other setup options<Icon name="chevronDown" size={14} /></summary>
        <div className="manual-form">
          <div className="manual-field is-wrap"><span>Claude Code shares your Claude connection. If you use an API key, run this command.</span>
            <CopyField text={CLAUDE_CODE_SETUP_COMMAND} ariaLabel="Copy Claude Code command" /></div>
          <div className="manual-field"><span>Any app that supports MCP: add a server named Spaces with this URL, then sign in.</span>
            <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" /></div>
        </div>
      </details>}
    </main>
  </div>;
}
