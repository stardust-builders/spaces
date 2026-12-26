"use client";

import Link from "next/link";
import { SignedInAccount } from "@/components/invites/SignedInAccount";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAMES, matchApp, type ConnectApp } from "../../../src/connect-apps";

import { ConnectSteps } from "@/lib/connect-steps";
import { CHAT_INSTRUCTION, GROK_PROMPT, MCP_URL, MUSE_PROMPT, SPACE_INSTRUCTION } from "@/lib/config";
import { CHAT_LINKS, CLAUDE_CODE_SETUP_COMMAND, chatWithText, GROK_BUILD_LINK, grokBotPrompt, MUSE_CHAT_LINK, PHONE_SETTINGS_LINK, SETTINGS_LINK } from "@/lib/connect";
import { FILL_FIRST, FILL_NEXT } from "@/lib/import-prompt";
import { SpacesMark } from "@/components/Brand";
import { Icon } from "@/components/ui/Icon";
import { CopyButton, CopyField, useToast } from "@/components/ui/client";
import { isListedApp, ListedConnect, type ListedApp } from "./ListedAppSetup";
import { AppMark, NeedHelp, OpenLink, SetupCard, usePhone } from "./steps";
import { SetupCelebrate } from "./SetupCelebrate";
import { ClipboardHandoff } from "./ClipboardHandoff";
import { SetupIntro } from "./SetupIntro";
import "@/components/storage/zdr.css";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
type Haul = { total: number; byApp: Partial<Record<ConnectApp, number>>; used?: ConnectApp[] };
type Stage = 1 | 2 | 3;

/** Apps with no custom-instructions setting get the line as a chat message they keep in their own memory. */
const IN_CHAT: readonly ConnectApp[] = ["grok", "muse", "gemini"];
const UNNAMED_AT_CONNECT: readonly ConnectApp[] = ["gemini"];
/** Apps that need Spaces turned on in a chat before they use it. */
const CHAT_HINT: Partial<Record<ConnectApp, string>> = {
  chatgpt: "Not using Spaces? Pick it from the + menu.",
  gemini: "Type @ and pick Spaces first.",
};

/** Shown while we wait for the app's first request to Spaces: the connection signal. */
function Waiting({ app }: { app: ConnectApp }) {
  return <div className="setup-live"><span className="checklist-spin" aria-hidden="true" /><span role="status">Waiting for {APP_NAMES[app]}…</span></div>;
}

/** Step 1 for apps without a directory listing: that app's own way to add Spaces. */
function Connect({ app, email }: { app: ConnectApp; email?: string | null }) {
  if (app === "grok") return <>
    <SetupCard title="Add Spaces to Grok Bot">
      <p>Send this message, then sign in.</p>
      <div className="listed-actions">
        <OpenLink href={grokBotPrompt(GROK_PROMPT)} primary>Open Grok Bot</OpenLink>
        <CopyButton text={GROK_PROMPT} label="Copy" copiedLabel="Copied" className="btn btn-secondary" />
      </div>
      <Waiting app={app} />
    </SetupCard>
    <NeedHelp>
      <p>Sign in with {email ? <b>{email}</b> : "the email you use for Spaces"}. The sign-in page may say “Cursor”. That’s expected.</p>
      <p>On grok.com, open Connectors, choose <b>Add a custom connector</b>, and use this link.</p>
      <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" />
      <div className="listed-actions"><a className="btn btn-secondary" href={GROK_BUILD_LINK}>Add to Grok Build</a></div>
    </NeedHelp>
  </>;
  if (app === "muse") return <>
    <SetupCard title="Add Spaces to Muse">
      <ClipboardHandoff text={MUSE_PROMPT} item="message" href={MUSE_CHAT_LINK} openLabel="Open Muse"
        destination="Paste it into a new Muse chat and send it, then sign in." />
      <Waiting app={app} />
    </SetupCard>
    <NeedHelp>
      <p>Sign in with {email ? <b>{email}</b> : "the email you use for Spaces"}. If Muse asks for a server link, use this one.</p>
      <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" />
    </NeedHelp>
  </>;
  if (app === "gemini") return <>
    <ConnectSteps app={app} />
    <p className="wizard-wait"><span aria-hidden="true" />Waiting for {APP_NAMES[app]}…</p>
  </>;
  return <SetupCard title="Add Spaces">
    <p>Add a server named Spaces with this link, then sign in.</p>
    <CopyField text={MCP_URL} ariaLabel="Copy Spaces server URL" />
  </SetupCard>;
}

const STEPS = ["Connect", "Add notes", "Automate"] as const;
type StepState = "done" | "now" | "todo" | "skipped";

/** The app's three steps by name, so it's always clear what's finished and what's next. */
function StepRail({ states }: { states: StepState[] }) {
  return <ol className="setup-rail" aria-label="Setup steps">
    {STEPS.map((label, i) => <li key={label} className={`is-${states[i]}`} aria-current={states[i] === "now" ? "step" : undefined}>
      <i aria-hidden="true" />
      <span>{states[i] === "done" && <Icon name="check" size={13} />}{label}
        <span className="sr">{states[i] === "done" ? ", done" : states[i] === "skipped" ? ", skipped" : states[i] === "now" ? ", current step" : ""}</span></span>
    </li>)}
  </ol>;
}

/** Step 2: the app saves what it already knows. Later apps first see what's there, then add what's missing. */
function Fill({ app, saved, onSkip }: { app: ConnectApp; saved: number; onSkip: () => void }) {
  const name = APP_NAMES[app];
  const prompt = saved ? FILL_NEXT : FILL_FIRST;
  const link = chatWithText(app, prompt);
  const open = CHAT_LINKS[app as keyof typeof CHAT_LINKS];
  return <SetupCard>
    <p>{saved ? `${name} can already see your ${plural(saved, "note")}. Let it add what’s missing.`
      : `${name} already knows you. Let it save the useful parts.`}</p>
    {CHAT_HINT[app] && <small className="setup-hint">{CHAT_HINT[app]}</small>}
    {link ? <>
      <p>Open {name} and press Send on the message we’ve prepared.</p>
      <div className="listed-actions"><OpenLink href={link} primary>{`Open ${name}`}</OpenLink></div>
      <details className="setup-copy-fallback">
        <summary>Message missing?</summary>
        <ClipboardHandoff text={prompt} item="message" destination={`Paste it into a new ${name} chat and send it.`} />
      </details>
    </> : <ClipboardHandoff text={prompt} item="message" href={open} openLabel={`Open ${name}`}
      destination={`Paste it into a new ${name} chat and send it.`} />}
    <div className="setup-live"><span className="checklist-spin" aria-hidden="true" /><span role="status">Waiting for {name}…</span>
      <button type="button" className="setup-text-btn" onClick={onSkip}>Skip</button></div>
  </SetupCard>;
}

/** Step 3: the custom instruction. We can't see it in the app, so the person confirms it. */
function Automatic({ app, children }: { app: ConnectApp; children: ReactNode }) {
  const phone = usePhone();
  const name = APP_NAMES[app];
  const chat = IN_CHAT.includes(app);
  const text = chat ? CHAT_INSTRUCTION : SPACE_INSTRUCTION;
  const prefilled = app === "grok" ? grokBotPrompt(text) : null;
  const settingsApp = app === "claude" || app === "chatgpt" ? app : undefined;
  const settings = settingsApp ? (phone ? PHONE_SETTINGS_LINK : SETTINGS_LINK)[settingsApp] : undefined;
  const path = app === "claude" ? ["Claude settings", "Your Claude", "Instructions"]
    : app === "chatgpt" ? ["ChatGPT settings", "Personalization", "Custom instructions"] : null;
  const href = settings ?? (app === "muse" ? MUSE_CHAT_LINK : app === "gemini" ? CHAT_LINKS.gemini : undefined);
  const where = path ? `In ${name}, paste it into ${path[2]} and save.`
    : chat ? `Paste it into a ${name} chat and send it.` : "Paste it into the app’s custom instructions and save.";
  return <SetupCard title={settingsApp ? undefined : `Help ${name} remember`}>
    {prefilled ? <>
      <p>Open Grok Bot and send the prepared instruction.</p>
      <div className="listed-actions"><OpenLink href={prefilled} primary>Open Grok Bot</OpenLink></div>
      <details className="setup-copy-fallback">
        <summary>Message missing?</summary>
        <ClipboardHandoff text={text} item="instruction" destination={where} />
      </details>
    </> : <ClipboardHandoff text={text} item="instruction" href={href} destination={where} settingsApp={settingsApp}
      openLabel={settings ? `Open ${name} settings` : `Open ${name}`}>
      {path && <ol className="setup-paste-path" aria-label="Where to paste">
        {path.map((step) => <li key={step}>{step}</li>)}
      </ol>}
    </ClipboardHandoff>}
    {children}
  </SetupCard>;
}

/**
 * The connect screen: one row per app. Each app takes three short steps, one card at a time: connect, fill your space
 * (the app saves what it already knows), make it automatic (the custom instruction). Ticking Done collapses the row
 * and opens the next app. Any app can be skipped or opened in any order. A short intro explains the back and forth
 * once, before the first app.
 */
export function ConnectChecklist({ apps, other, connected: initial, fromAgents, focus, email, introSeen = true, appsDone = [], appsSkipped = [], storage = null }: {
  apps: readonly ConnectApp[]; other: string[]; connected: ConnectApp[]; fromAgents: boolean; focus?: ConnectApp; email?: string | null;
  introSeen?: boolean; appsDone?: ConnectApp[]; appsSkipped?: ConnectApp[];
  /** The member's own Postgres provider when Zero Data Retention is on. */
  storage?: string | null;
}) {
  const toast = useToast();
  const [polled, setLive] = useState(initial);
  const [open, setOpen] = useState<ConnectApp | null>(() =>
    focus && apps.includes(focus) ? focus : fromAgents ? null : apps.find((app) => !appsDone.includes(app) && !appsSkipped.includes(app)) ?? null);
  // Gemini reports a generic client name while connecting, so an unnamed app that connects during their setup is them.
  const [claimed, setClaimed] = useState<ConnectApp | null>(null);
  const newOther = polled.includes("other") && !initial.includes("other");
  const claim = claimed ?? (open && UNNAMED_AT_CONNECT.includes(open) && newOther ? open : null);
  useEffect(() => { if (claim && !claimed) setClaimed(claim); }, [claim, claimed]);
  const live = claim && newOther && !polled.includes(claim) ? [...polled, claim] : polled;
  const [haul, setHaul] = useState<Haul | null>(null);
  const [pending, setPending] = useState(false);
  const [intro, setIntro] = useState(!fromAgents && !introSeen && initial.length === 0);
  const [doneApps, setDoneApps] = useState(appsDone);
  const [skippedApps, setSkippedApps] = useState(appsSkipped);
  const [fillSkipped, setFillSkipped] = useState<ConnectApp[]>([]);
  const focused = fromAgents && (isListedApp(focus) || focus === "muse") ? focus : undefined;
  const visible = focused ? [focused] : apps;
  const complete = visible.length > 0 && visible.every((app) => live.includes(app));
  // ChatGPT and Muse finish signing in before their first request, so we also look up their sign-in (a POST check).
  const GRANT_CHECKED: readonly ConnectApp[] = ["chatgpt", "muse"];
  const needsChatGPT = visible.some((app) => GRANT_CHECKED.includes(app) && !live.includes(app));
  const [started, setStarted] = useState<ListedApp[]>([]);
  const waitingOnGrant = (started.includes("chatgpt") && !live.includes("chatgpt")) || (open === "muse" && !live.includes("muse"));
  const [checking, setChecking] = useState<ListedApp | null>(null);
  const [feedback, setFeedback] = useState<Partial<Record<ListedApp, string>>>({});
  const checkRef = useRef<(app: ListedApp) => Promise<ConnectApp[] | null>>(async () => null);
  const nextApp = (after?: ConnectApp, done = doneApps, skipped = skippedApps) =>
    visible.find((app) => app !== after && !done.includes(app) && !skipped.includes(app)) ?? null;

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
        (waitingOnGrant && Date.now() - lastAuthorizationCheck >= 5_000));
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
  }, [complete, needsChatGPT, waitingOnGrant]);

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

  const hasConnection = visible.some((app) => live.includes(app));
  // What each connected app has saved so far: the fill step finishes itself when its first notes land.
  useEffect(() => {
    if (!hasConnection) return;
    const abort = new AbortController();
    const stop = Date.now() + 30 * 60_000;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const r = await fetch("/api/onboard/haul", { signal: abort.signal, cache: "no-store" });
        if (r.ok && !abort.signal.aborted) {
          const next = await r.json() as Haul;
          setHaul((was) => was && JSON.stringify(was) === JSON.stringify(next) ? was : next);
        }
      } catch { /* try again on the next tick */ }
      if (!abort.signal.aborted && Date.now() < stop) timer = setTimeout(check, document.hidden ? 30000 : 4000);
    }
    check();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [hasConnection]);

  async function saveProgress(body: object) {
    const response = await fetch("/api/onboard/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error();
  }

  function save(body: object) {
    void saveProgress(body).catch(() => toast("We couldn't save that. Try again.", true));
  }

  function markApp(app: ConnectApp, state: "done" | "skipped" | "open") {
    const done = state === "done" ? [...doneApps.filter((a) => a !== app), app] : doneApps.filter((a) => a !== app);
    const skipped = state === "skipped" ? [...skippedApps.filter((a) => a !== app), app] : skippedApps.filter((a) => a !== app);
    setDoneApps(done);
    setSkippedApps(skipped);
    if (state !== "open" && !focused) setOpen(nextApp(app, done, skipped));
    save({ action: "app", app, state });
  }

  function startSetup() {
    setIntro(false);
    save({ action: "intro" });
  }

  async function finish(app?: ConnectApp) {
    setPending(true);
    try {
      if (app) {
        await saveProgress({ action: "app", app, state: "done" });
        window.location.replace("/space/agents");
      } else {
        await saveProgress({ action: complete ? "done" : "skip" });
        window.location.assign("/start/complete");
      }
    } catch {
      setPending(false);
      toast("We couldn't save that. Try again.", true);
    }
  }

  if (intro) return <SetupIntro apps={visible} onStart={startSetup} email={email} />;

  const stageOf = (app: ConnectApp): Stage => !live.includes(app) ? 1
    : doneApps.includes(app) || (haul?.byApp[app] ?? 0) > 0 || haul?.used?.includes(app) || fillSkipped.includes(app) ? 3 : 2;
  // Progress counts the three steps of every app that isn't skipped.
  const counted = visible.filter((app) => !skippedApps.includes(app) || live.includes(app));
  const stepsDone = counted.reduce((sum, app) => sum + (doneApps.includes(app) ? 3 : stageOf(app) - 1), 0);
  const percent = counted.length ? Math.round(stepsDone / (counted.length * 3) * 100) : 0;

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href={fromAgents ? "/space" : "/"}><SpacesMark size={22} /><span>Spaces</span></Link>
      {fromAgents ? <Link className="wizard-skip-link" href="/space/agents">Back to Apps</Link>
        : <Link className="wizard-skip-link" href="/start?step=1">Change apps</Link>}
    </header>
    <SignedInAccount email={email} />
    <main className="invite-card wizard-card checklist" id="main">
      <h1>{focused ? `Set up ${APP_NAMES[focused]}` : fromAgents ? "Connect an app" : "Connect your apps"}</h1>
      {storage && !fromAgents && <div className="ob-head-pill">
        <span className="zdr-pill" title="Your notes are stored only in your own database"><Icon name="lock" size={13} strokeWidth={2} />Zero Data Retention</span>
      </div>}
      {!fromAgents && <div className="wizard-bar setup-bar" role="progressbar" aria-label="Setup progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ transform: `scaleX(${percent / 100})` }} />
      </div>}

      <ul className="wizard-checklist checklist-apps">
        {visible.map((app) => {
          const on = live.includes(app);
          const done = doneApps.includes(app);
          const skipped = skippedApps.includes(app) && !done;
          const listed = isListedApp(app);
          const individual = fromAgents && focus === app;
          const expanded = focused === app || open === app;
          const name = APP_NAMES[app];
          const notes = on ? haul?.byApp[app] ?? 0 : 0;
          const stage = stageOf(app);
          const status = done ? "Set up" : on ? notes ? `${plural(notes, "note")} added` : "Connected"
            : skipped ? "Skipped" : listed && started.includes(app) ? "Setup started" : null;
          const head = <>
            <span className="checklist-tile">
              <AppMark app={app} />
              <SetupCelebrate connected={on} done={done} />
            </span>
            <span className="grow">
              {!focused && <b>{name}</b>}
              {status && !(expanded && !done) && <small role="status" className={on || done ? "is-on" : undefined}>
                {(on || done) && <Icon name="check" size={14} />}{status}
              </small>}
            </span>
            {!focused && <Icon name="chevronDown" size={18} />}
          </>;
          const others = (haul?.total ?? 0) - notes;
          return <li key={app} id={`connect-${app}`} className={`connect-row${expanded ? " is-open" : ""}${done ? " is-done" : ""}${focus === app && !on && !focused ? " is-focus" : ""}`}>
            {focused ? <div className="connect-row-head">{head}</div>
              : <button type="button" className="connect-row-head connect-row-toggle" aria-expanded={expanded} aria-controls={`connect-${app}-panel`}
                onClick={() => setOpen(expanded ? null : app)}>{head}</button>}
            {expanded && <div className="connect-panel" id={`connect-${app}-panel`}>
              {!done && <StepRail states={[
                on ? "done" : "now",
                !on ? "todo" : stage === 2 ? "now" : fillSkipped.includes(app) && !notes && !haul?.used?.includes(app) ? "skipped" : "done",
                stage === 3 ? "now" : "todo",
              ]} />}
              {stage === 1 && (listed
                ? <ListedConnect app={app} checking={checking === app} started={started.includes(app)} message={feedback[app]} email={email}
                  onOpen={() => {
                    setStarted((was) => was.includes(app) ? was : [...was, app]);
                    setFeedback((was) => ({ ...was, [app]: undefined }));
                  }} onCheck={() => void checkConnection(app)} />
                : <Connect app={app} email={email} />)}
              {stage === 2 && <Fill app={app} saved={others} onSkip={() => setFillSkipped((was) => [...was, app])} />}
              {stage === 3 && (individual && done
                ? <Link className="btn btn-primary" href="/space/agents">Back to Apps</Link>
                : <Automatic app={app}>
                  {individual ? <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void finish(app)}>Done</button>
                    : <label className="setup-check"><input type="checkbox" checked={done} onChange={(e) => markApp(app, e.target.checked ? "done" : "open")} />Done</label>}
                </Automatic>)}
              {!done && !focused && <button type="button" className="setup-text-btn setup-skip-app" onClick={() => markApp(app, "skipped")}>Skip {name} for now</button>}
            </div>}
          </li>;
        })}
        {!focused && other.filter((name) => !fromAgents || matchApp(name) !== "gemini").map((name) => <li key={name} className="connect-row">
          <div className="connect-row-head">
            <span className="checklist-tile"><AppMark app="other" /></span><span className="grow"><b>{name}</b></span>{matchApp(name) === "gemini" ? <Link className="btn btn-secondary btn-sm" href="/connect?app=gemini">Connect separately</Link> : <small className="wizard-unsupported">Not supported yet</small>}
          </div>
        </li>)}
      </ul>

      {!fromAgents && <div className="wizard-actions wizard-continue">
        <button className="btn btn-primary btn-lg" type="button" disabled={pending || !live.length} onClick={() => void finish()}>Finish setup</button>
        {!live.length && <small>Connect one app to open your space.</small>}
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
