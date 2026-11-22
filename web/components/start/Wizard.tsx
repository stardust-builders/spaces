"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP_NAMES, isConnectApp, type ConnectApp } from "../../../src/connect-apps";
import type { SetupProgress, SetupStep } from "../../../src/onboarding";
import { ConnectSteps } from "@/lib/connect-steps";
import { CHAT_LINKS, CLAUDE_LINK, CHATGPT_LINK, CURSOR_LINK, GROK_LINK } from "@/lib/connect";
import { MCP_URL } from "@/lib/config";
import { CopyButton } from "@/components/ui/client";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { ago } from "@/lib/format";
import type { Activity } from "@/lib/activity";

const APP_MARKS: Record<ConnectApp, string> = {
  claude: "claude", chatgpt: "openai", cursor: "cube", grok: "grok", "claude-code": "claudecode", instinct: "plug", other: "plug",
};

const FIRST_NOTE = "Please remember in Spaces that I started using Spaces today, and that I like answers short and to the point.";
const TRY_RECALL = "What do you know about me from Spaces?";
type FirstNote = NonNullable<Activity["note"]>;
const urlFor = (step: SetupStep, app?: ConnectApp) => `/start?step=${step}${app ? `&app=${app}` : ""}`;

async function saveProgress(update: { action: string; step?: SetupStep; app?: ConnectApp }): Promise<SetupProgress> {
  const response = await fetch("/api/onboard/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(update) });
  if (!response.ok) throw new Error("Unable to save setup");
  return response.json();
}

// Runs inside the tap on an app: opens that app's add-Spaces page (and copies the link it will ask for) so the friend needs no second tap.
function launch(app: ConnectApp) {
  const web: Partial<Record<ConnectApp, string>> = { claude: CLAUDE_LINK, chatgpt: CHATGPT_LINK, grok: GROK_LINK };
  if (app !== "claude" && app !== "cursor" && app !== "claude-code" && app !== "other") void navigator.clipboard?.writeText(MCP_URL).catch(() => {});
  if (app === "cursor") location.href = CURSOR_LINK;
  else if (web[app]) window.open(web[app], "_blank", "noopener,noreferrer");
}

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true"><M id={APP_MARKS[app]} size={16} /></span>;
}

export function Wizard({ progress, app, step }: { progress: SetupProgress; app?: ConnectApp; step: SetupStep }) {
  const router = useRouter();
  const [state, setState] = useState(progress);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<FirstNote | null>(null);
  const [recalled, setRecalled] = useState(false);
  const recallMode = state.connected.length > 1;
  const busy = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const currentVisit = state.app === app && state.step === step;
  const name = app && app !== "other" ? APP_NAMES[app] : "your app";
  const chat = app && Object.hasOwn(CHAT_LINKS, app) ? CHAT_LINKS[app as keyof typeof CHAT_LINKS] : undefined;
  const prompt = (app === "chatgpt" ? "@Spaces " : "") + (recallMode ? TRY_RECALL : FIRST_NOTE);
  const starting = state.step_started_at;
  const noteSince = state.note_started_at;

  async function transition(update: Parameters<typeof saveProgress>[0], to: string, replace = false) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(false);
    try {
      const saved = await saveProgress(update);
      if (update.action === "connected" && saved.app !== update.app) {
        busy.current = false;
        setPending(false);
        return;
      }
      if (to === "/space") window.location.assign(to);
      else if (replace) router.replace(to);
      else router.push(to);
    } catch { setError(true); busy.current = false; setPending(false); }
  }

  function visit(next: SetupStep, selected?: ConnectApp) {
    return transition({ action: "visit", step: next, app: selected }, urlFor(next, selected));
  }

  useEffect(() => { if (step > 1) title.current?.focus(); }, [step]);

  useEffect(() => {
    if (!app && !location.search) {
      const hash = location.hash.slice(1).toLowerCase();
      const aliases: Record<string, ConnectApp> = { openai: "chatgpt", claudecode: "claude-code", vscode: "other", "vs-code": "other", code: "other" };
      const selected = isConnectApp(hash) ? hash : Object.hasOwn(aliases, hash) ? aliases[hash] : null;
      if (selected) { router.replace(urlFor(2, selected)); return; }
    }
    if (currentVisit && !state.skipped_at && starting) return;
    if (busy.current) return;
    let live = true;
    void saveProgress({ action: "visit", step, app }).then((saved) => { if (live) setState(saved); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [app, step, currentVisit, starting, state.skipped_at, router]);

  useEffect(() => {
    if (!app || !currentVisit || !starting || ![2, 3, 4].includes(step)) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const since = step === 2 ? starting : noteSince ?? starting;
    const query = new URLSearchParams({ app, since });
    async function check() {
      try {
        if (step === 2) {
          const response = await fetch("/api/onboard/connection?" + query, { signal: abort.signal, cache: "no-store" });
          if (response.ok && (await response.json()).connected && !abort.signal.aborted && !busy.current) {
            await transition({ action: "connected", app }, urlFor(5, app), true);
            if (abort.signal.aborted) return;
          }
        } else {
          const endpoint = step === 4 ? "/api/onboard/first-note?"
            : "/api/activity?";
          const params = recallMode && step === 3 ? new URLSearchParams({ since }) : query;
          const response = await fetch(endpoint + params, { signal: abort.signal, cache: "no-store" });
          if (response.ok && !abort.signal.aborted) {
            if (recallMode && step === 3) {
              const activity: Activity = await response.json();
              if (abort.signal.aborted) return;
              if (activity.calls.some((c) => c.ok && c.app === app && c.at >= since && ["get_context", "read", "search"].includes(c.tool))) {
                setRecalled(true);
                timer = setTimeout(() => {
                  if (!abort.signal.aborted) void transition({ action: "visit", step: 5, app }, urlFor(5, app), true);
                }, 1400);
                return;
              }
            } else {
              const { note }: { note?: FirstNote | null } = await response.json();
              if (abort.signal.aborted) return;
              if (note) {
                setNote(note);
                if (step === 3 && !busy.current) {
                  timer = setTimeout(() => {
                    if (!abort.signal.aborted) void transition({ action: "visit", step: 4, app }, urlFor(4, app), true);
                  }, 1000);
                }
                return;
              }
            }
          }
          if (step === 4) return;
        }
      } catch {
        // A connection or note can still arrive after a brief network interruption.
      }
      if (!abort.signal.aborted) timer = setTimeout(check, document.hidden ? 6000 : 1500);
    }
    void check();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [app, step, currentVisit, starting, noteSince, recallMode, name]);

  const skip = () => step === 3 || step === 4 ? visit(5, app) : transition({ action: "skip" }, "/space");
  const back = () => step === 2 ? visit(1) : visit(5, app);
  const connected = state.connected;

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="logo" href="/"><i aria-hidden="true" />Spaces</Link>
      <button className="btn btn-ghost" type="button" disabled={pending} onClick={skip}>Skip for now</button>
    </header>
    <main className="invite-card wizard-card" id="main">
      <div className="wizard-progress" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={5} aria-valuenow={step}>
        {[1, 2, 3, 4, 5].map((part) => <span key={part} className={part <= step ? "filled" : undefined} />)}
      </div>
      <div className="wizard-top">
        <p>Step {step} of 5</p>
        {step > 1 && step < 5 && <button className="btn btn-ghost" type="button" onClick={back} disabled={pending}><Icon name="chevronLeft" size={16} />Back</button>}
      </div>
      {step === 1 && <>
        <h1 tabIndex={-1} ref={title}>Which AI app do you use most?</h1>
        <p className="invite-intro">Tap one and we’ll open it so you can add Spaces. You can add more later.</p>
        <div className="wizard-apps">
          {(Object.keys(APP_NAMES) as ConnectApp[]).map((id) => <button key={id} type="button" disabled={pending}
            className={`btn ${id === "other" ? "btn-ghost wizard-other" : "btn-secondary"}`} onClick={() => { setNote(null); setRecalled(false); launch(id); void visit(2, id); }}>
            <AppMark app={id} />{APP_NAMES[id]}{connected.includes(id) && <Icon name="check" size={15} />}
          </button>)}
        </div>
      </>}
      {step === 2 && app && <>
        <h1 tabIndex={-1} ref={title}>Connect {name}</h1>
        <div className="wizard-connect"><ConnectSteps app={app} /></div>
        <p className="wizard-wait" role="status"><span aria-hidden="true" />Waiting for {name} to connect…</p>
        <button className="btn btn-ghost invite-full" type="button" disabled={pending}
          onClick={() => transition({ action: "connected", app }, urlFor(5, app))}>I&apos;ve added Spaces</button>
      </>}
      {step === 3 && <>
        <h1 tabIndex={-1} ref={title}>{recallMode ? `Ask ${name} what it remembers` : `Ask ${name} to save a note`}</h1>
        <p className="invite-intro">Send this message in {name}.</p>
        <blockquote className="wizard-prompt">{prompt}</blockquote>
        <div className="wizard-actions">
          <CopyButton text={prompt} label="Copy message" className="btn btn-secondary" />
          {chat && <a className="btn btn-primary" href={chat} target="_blank" rel="noopener noreferrer">Open {name}<Icon name="external" size={16} /></a>}
        </div>
        <p className="wizard-wait" role="status"><span aria-hidden="true" />
          {note ? "Got it! Your note is here." : recalled ? `${name} checked your notes.`
            : recallMode ? `Waiting for ${name} to check your notes…` : `${name} is connected. This page moves on when your note arrives.`}
        </p>
        <button className="btn btn-ghost invite-full" type="button" disabled={pending} onClick={() => visit(5, app)}>I&apos;m done</button>
        <details className="wizard-try"><summary>Nothing happening?</summary>
          <p>In your chat, make sure Spaces is turned on. If {name} asks to use Spaces, choose <strong>Allow</strong>.</p>
        </details>
      </>}
      {step === 4 && <>
        <h1 tabIndex={-1} ref={title}>{note ? `${name} saved your first note` : "Your first note"}</h1>
        {note ? <div className="wizard-first-note">
          <b>{note.title}</b><p>{note.text}</p><small>Saved by {name} · {ago(note.at)} · {note.topic}</small>
        </div> : <p className="invite-intro" role="status">Looking for your note…</p>}
        <div className="wizard-actions">
          <button className="btn btn-primary" type="button" disabled={pending} onClick={() => visit(5, app)}>Looks good</button>
          {note && <Link className="btn btn-secondary" href={note.href + "?edit=1"}>Edit note</Link>}
        </div>
      </>}
      {step === 5 && <>
        <h1 tabIndex={-1} ref={title}>You&apos;re set!</h1>
        <p className="invite-intro">{name === "your app" ? "Your app" : name} can now save and find notes in Spaces.</p>
        <div className="wizard-actions">
          <button className="btn btn-primary btn-lg" type="button" disabled={pending} onClick={() => transition({ action: "done" }, "/space")}>Go to my space</button>
          <button className="btn btn-secondary btn-lg" type="button" disabled={pending} onClick={() => visit(3, app)}>Try it</button>
        </div>
        <div className="wizard-connected">
          {[...new Set([...connected, "claude", "chatgpt", "cursor", "grok"] as ConnectApp[])].map((id) => <div key={id}>
            <AppMark app={id} /><b>{APP_NAMES[id]}</b>
            {connected.includes(id) ? <small><Icon name="check" size={15} />Connected</small>
              : <button className="btn btn-secondary" type="button" disabled={pending} aria-label={`Connect ${APP_NAMES[id]}`}
                onClick={() => { setNote(null); setRecalled(false); launch(id); void visit(2, id); }}>Connect</button>}
          </div>)}
          <button className="btn btn-ghost" type="button" disabled={pending} onClick={() => visit(1)}>More apps</button>
        </div>
      </>}
      {error && <p className="wizard-wait" role="status">We couldn&apos;t save your progress. Try again.</p>}
    </main>
    <Link className="btn btn-ghost wizard-help" href="/docs">Need help?</Link>
  </div>;
}
