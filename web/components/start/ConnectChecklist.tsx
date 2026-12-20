"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAMES, matchApp, type ConnectApp } from "../../../src/connect-apps";

import { ConnectSteps, MuseTestStep } from "@/lib/connect-steps";
import { CHAT_INSTRUCTION, GROK_PROMPT, MCP_URL, SPACE_INSTRUCTION } from "@/lib/config";
import { CLAUDE_CODE_SETUP_COMMAND, GROK_BUILD_LINK, grokBotPrompt } from "@/lib/connect";
import { FIRST_IMPORT, FIRST_RECALL } from "@/lib/import-prompt";
import { BrandLogo, isBrandApp, SpacesMark } from "@/components/Brand";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, CopyField, useToast } from "@/components/ui/client";
import { isListedApp, ListedAppSetup, type ListedApp } from "./ListedAppSetup";
import { NeedHelp, OpenLink, OptionalSteps, Step } from "./steps";

const MARKS: Partial<Record<ConnectApp, string>> = { instinct: "plug", other: "plug" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
type Haul = { total: number; byApp: Partial<Record<ConnectApp, number>> };

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">
    {isBrandApp(app) ? <BrandLogo app={app} size={18} /> : <M id={MARKS[app] ?? "plug"} size={18} />}
  </span>;
}

/**
 * What "Connect" opens for each app: that app's own way to add Spaces, for a phone or a computer.
 * Claude and ChatGPT use ListedAppSetup for their directory listings.
 * - Grok: the main Grok adds Spaces itself from a chat message, on any device, also for the person's other Grok agents.
 * Every app hands off to Spaces sign-in, then offers the custom instruction and the import prompt.
 */
function ConnectPanel({ app, email, connected, imported }: { app: ConnectApp; email?: string | null; connected: boolean; imported: boolean }) {
  const name = APP_NAMES[app];

  // Custom instruction: the line that makes the app check and save to Spaces in every chat. Muse and Grok Bot have no
  // custom-instructions setting, so they get it as a chat message to keep in their own memory.
  const inChat = app === "muse" || app === "grok";
  const instructionText = inChat ? CHAT_INSTRUCTION : SPACE_INSTRUCTION;
  const instruction = <Step title={`Tell ${name} to use Spaces`}>
    <p>{app === "grok" ? "Grok Bot has no custom instructions setting. Send it this message so it remembers."
      : app === "muse" ? "Send this in a Muse chat so Muse remembers it."
      : "In the app’s settings, find custom instructions. Add this line to your existing instructions."}</p>
    <blockquote className="connect-quote">{instructionText}</blockquote>
    <div className="listed-actions">
      {app === "grok" && <OpenLink href={grokBotPrompt(instructionText)}>Open Grok Bot</OpenLink>}
      <CopyButton text={instructionText} label={inChat ? "Copy message" : "Copy line"} copiedLabel="Copied" className="btn btn-secondary" ariaLabel="Copy custom instruction" />
    </div>
  </Step>;

  const importStep = <Step title="Bring your context into Spaces">
    <p>Paste this in a {name} chat where you’ve worked on something. If asked, enable Spaces in that chat.</p>
    <div className="listed-actions"><CopyButton text={FIRST_IMPORT} label="Copy import prompt" className="btn btn-secondary" /></div>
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
        <div className="listed-actions"><CopyButton text={FIRST_RECALL} label="Copy question" className="btn btn-secondary" /></div>
      </Step>
    </ol>}
    <OptionalSteps>{instruction}{importStep}</OptionalSteps>
  </div>;

  // Grok: the primary Grok Bot adds Spaces itself from a chat message, for all the person's bots. The deep link opens it
  // with the message typed in; the copy button covers grok.com and a phone without the app.
  if (app === "grok") return <div className="connect-panel">
    <ol className="manual-steps">
      <Step title="Send the setup message to Grok Bot">
        <p>This opens your main bot with the message filled in. Send it, and Grok adds Spaces for all your bots.</p>
        <div className="listed-actions">
          <OpenLink href={grokBotPrompt(GROK_PROMPT)} primary>Open Grok Bot</OpenLink>
          <CopyButton text={GROK_PROMPT} label="Copy message" copiedLabel="Copied" className="btn btn-secondary" />
        </div>
        <small className="connect-panel-fallback">On grok.com, copy the message and send it in a new chat.</small>
      </Step>
      <Step title="Sign in to Spaces">
        <p>Grok replies with a sign-in link. Open it and sign in with {email ? <b>{email}</b> : "the email you use for Spaces"}.</p>
        <p>The approval page may say the app calls itself “Cursor”. That’s expected: Grok’s connectors sign in through Cursor.</p>
      </Step>
    </ol>
    <NeedHelp>
      <p>If Grok can’t add it from the chat, open grok.com/connectors, choose <b>Add a custom connector</b>, and use this link.</p>
      <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" />
      <p>Using the Grok Build editor?</p>
      <div className="listed-actions"><a className="btn btn-secondary" href={GROK_BUILD_LINK}>Add to Grok Build</a></div>
    </NeedHelp>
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
          const listed = isListedApp(app);
          const expanded = focused === app || open === app;
          const name = APP_NAMES[app];
          const notes = done ? haul?.byApp[app] : undefined;
          // The same row for every app: the whole header opens and closes the steps, so the only filled buttons on
          // the page are real actions inside the open panel.
          const head = <>
            <span className="checklist-tile"><AppMark app={app} /></span>
            <span className="grow">
              {!focused && <b>{name}</b>}
              <small role="status" className={done ? "is-on" : undefined}>
                {done && <Icon name="check" size={14} />}
                {done ? "Connected" : listed && started.includes(app) ? "Setup started" : "Not connected"}
                {notes ? <><span className="checklist-sep" aria-hidden="true">·</span>{plural(notes, "note")}</> : null}
              </small>
            </span>
          </>;
          return <li key={app} id={`connect-${app}`} className={`connect-row${done ? " is-on" : ""}${expanded ? " is-open" : ""}${focus === app && !done && !focused ? " is-focus" : ""}`}>
            {focused ? <div className="connect-row-head">{head}</div>
              : <button type="button" className="connect-row-head connect-row-toggle" aria-expanded={expanded} aria-controls={`connect-${app}-panel`}
                onClick={() => setOpen(expanded ? null : app)}>
                {head}<Icon name="chevronDown" size={18} />
              </button>}
            {expanded && (listed
              ? <ListedAppSetup app={app} connected={done} checking={checking === app}
                message={feedback[app]} email={email} onOpen={() => {
                  setStarted((was) => was.includes(app) ? was : [...was, app]);
                  setFeedback((was) => ({ ...was, [app]: undefined }));
                }} onCheck={() => void checkConnection(app)} />
              : <div id={`connect-${app}-panel`}><ConnectPanel app={app} email={email} connected={done} imported={!!haul?.byApp[app]} /></div>)}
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
