"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP_NAMES, DAILY_APPS, connectOption, isConnectApp, isPublicDailyApp, type ConnectApp } from "../../../src/connect-apps";
import { parseOtherApps, setupProgress, type SetupProgress, type SetupStep } from "../../../src/setup-progress";
import { ConnectSteps } from "@/lib/connect-steps";
import { CLAUDE_ACCOUNT_NOTE, CHAT_LINKS, CLAUDE_LINK, CHATGPT_LINK, GROK_LINK, LISTING } from "@/lib/connect";
import { MCP_URL } from "@/lib/config";
import { CopyButton } from "@/components/ui/client";
import { M } from "@/components/Marks";
import { BrandLogo, isBrandApp, SpacesMark } from "@/components/Brand";
import { Icon } from "@/components/ui/Icon";
import { ago } from "@/lib/format";
import type { Activity } from "@/lib/activity";

const APP_MARKS: Record<ConnectApp, string> = {
  claude: "claude", chatgpt: "openai", grok: "grok", gemini: "plug", "claude-code": "claudecode", instinct: "plug", other: "plug",
};

const WHY = "Your agents only know what they've seen. Any agent that isn't connected becomes a blind spot: what it learns never reaches the others, and they start giving inconsistent answers. Connect everything you use daily so your context stays whole.";
const FIRST_NOTE = "Please remember in Spaces that I started using Spaces today, and that I like answers short and to the point.";
const TRY_RECALL = "What do you know about me from Spaces?";
type FirstNote = NonNullable<Activity["note"]>;
const urlFor = (step: SetupStep, app?: ConnectApp) => `/start?step=${step}${app ? `&app=${app}` : ""}`;

type ProgressUpdate = { action: string; step?: SetupStep; app?: ConnectApp; apps?: ConnectApp[]; other_text?: string };
async function saveProgress(update: ProgressUpdate): Promise<SetupProgress> {
  const response = await fetch("/api/onboard/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(update) });
  if (!response.ok) throw new Error("Unable to save setup");
  return response.json();
}

// Runs inside the tap on an app: opens that app's add-Spaces page (and copies the link it will ask for) so the friend needs no second tap.
function launch(app: ConnectApp) {
  const web: Partial<Record<ConnectApp, string>> = { claude: CLAUDE_LINK, chatgpt: LISTING.chatgpt ?? CHATGPT_LINK, grok: GROK_LINK };
  // The ChatGPT listing needs no pasted URL; the manual route does.
  const listed = app === "chatgpt" && LISTING.chatgpt;
  if (app !== "claude" && app !== "other" && !listed) void navigator.clipboard?.writeText(MCP_URL).catch(() => {});
  if (web[app]) window.open(web[app], "_blank", "noopener,noreferrer");
}

function AppMark({ app }: { app: ConnectApp }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">{isBrandApp(app) ? <BrandLogo app={app} size={16} /> : <M id={APP_MARKS[app]} size={16} />}</span>;
}

// "Cursor, Grok and ChatGPT"
const andList = (names: string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export function Wizard({ progress, live, app, step }: { progress: SetupProgress; live: ConnectApp[]; app?: ConnectApp; step: SetupStep }) {
  const router = useRouter();
  // Opened from Agents' "Connect": Back returns there, not to the onboarding agent picker.
  const fromAgents = useSearchParams().get("from") === "agents";
  const [state, setState] = useState(progress);
  const [picked, setPicked] = useState<ConnectApp[]>(() => [...new Set([...(progress.daily?.apps ?? []), ...live].filter(isPublicDailyApp))]);
  const [otherOn, setOtherOn] = useState(Boolean(progress.daily?.other_text));
  const [otherText, setOtherText] = useState(progress.daily?.other_text ?? "");
  const [skipAsk, setSkipAsk] = useState(false);
  const daily = state.daily;
  const checklist = setupProgress(state, live);
  const canContinue = picked.length > 0 || (otherOn && parseOtherApps(otherText).length > 0);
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
  const prompt = (app === "chatgpt" || app === "gemini" ? "@Spaces " : "") + (recallMode ? TRY_RECALL : FIRST_NOTE);
  const starting = state.step_started_at;
  const noteSince = state.note_started_at;

  async function transition(update: ProgressUpdate, to: string, replace = false) {
    if (busy.current) return;
    // The picker and checklist are gone (setup is one copy-paste prompt): leaving a per-app screen goes back to where it was opened.
    if (/^\/start\?step=5(&|$)/.test(to)) to = `/start?step=5${fromAgents ? "&from=agents" : ""}`;
    else if (/^\/start\?step=1(&|$)/.test(to)) to = `/start?step=1${fromAgents ? "&from=agents" : ""}`;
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
      const aliases: Record<string, ConnectApp> = { openai: "chatgpt", claudecode: "claude", vscode: "other", "vs-code": "other", code: "other" };
      const selected = isConnectApp(hash) ? connectOption(hash) : Object.hasOwn(aliases, hash) ? aliases[hash] : null;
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

  // From the checklist, skipping unconnected apps needs a second, explicit tap (see the reminder below).
  const back = () => step === 2 ? router.push(`/start?step=5${fromAgents ? "&from=agents" : ""}`) : visit(5, app);
  const connected = [...new Set([...state.connected, ...live])];
  const connect = (id: ConnectApp) => { setNote(null); setRecalled(false); launch(id); void visit(2, id); };

  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      {fromAgents && <Link className="wizard-skip-link" href="/space/agents">Cancel</Link>}
    </header>
    <main className="invite-card wizard-card" id="main">
      {step > 1 && step < 5 && <div className="wizard-top">
        <button className="btn btn-ghost" type="button" onClick={back} disabled={pending}><Icon name="chevronLeft" size={16} />Back</button>
      </div>}
      {step === 1 && <>
        <h1 tabIndex={-1} ref={title}>Which agents do you use daily?</h1>
        <p className="invite-intro">{WHY}</p>
        <div className="wizard-apps" role="group" aria-label="Agents you use daily">
          {DAILY_APPS.map((id) => { const on = picked.includes(id); return <button key={id} type="button" disabled={pending} aria-labelledby={id === "claude" ? "claude-option-label" : undefined} aria-describedby={id === "claude" ? "claude-account-note" : undefined} aria-pressed={on}
            className={`btn ${on ? "btn-primary" : "btn-secondary"} wizard-pick`} onClick={() => setPicked(on ? picked.filter((a) => a !== id) : [...picked, id])}>
            <AppMark app={id} /><span className="grow"><span id={id === "claude" ? "claude-option-label" : undefined}>{APP_NAMES[id]}</span>{id === "claude" && <small id="claude-account-note" className="wizard-pick-note">{CLAUDE_ACCOUNT_NOTE}</small>}{live.includes(id) && <small className="wizard-pick-note">Connected</small>}</span>{on && <Icon name="check" size={15} />}
          </button>; })}
          <button type="button" disabled={pending} aria-pressed={otherOn} className={`btn ${otherOn ? "btn-primary" : "btn-secondary"} wizard-pick wizard-other`}
            onClick={() => setOtherOn(!otherOn)}><AppMark app="other" /><span className="grow">Other</span>{otherOn && <Icon name="check" size={15} />}</button>
        </div>
        {otherOn && <div className="wizard-other-field">
          <label htmlFor="other-apps">Other agents you use</label>
          <input id="other-apps" className="input" value={otherText} maxLength={400} autoFocus={!otherText} autoComplete="off"
            placeholder="e.g. Perplexity, Copilot" onChange={(e) => setOtherText(e.target.value)} />
          <small>Separate names with commas. We&apos;ll save them and tell you when Spaces supports them.</small>
        </div>}
        <div className="wizard-actions wizard-continue">
          <button className="btn btn-primary btn-lg" type="button" disabled={pending || !canContinue}
            onClick={() => transition({ action: "select", apps: picked, other_text: otherOn ? otherText : "" }, urlFor(5))}>Continue</button>
          <small role="status">{canContinue ? "Next, you'll add Spaces to each one." : "Pick at least one agent."}</small>
        </div>
      </>}
      {step === 2 && app && <>
        <h1 tabIndex={-1} ref={title}>Manual setup</h1>
        <p className="invite-intro">Add Spaces to {name} yourself.</p>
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
      {step === 5 && daily && <>
        <h1 tabIndex={-1} ref={title}>{checklist.complete ? "You're set!" : "Connect your agents"}</h1>
        <p className="invite-intro">{checklist.complete
          ? "Every agent you use daily can now save to and read from the same space."
          : "Add Spaces to each app you use daily, so what one learns reaches the others."}</p>
        {checklist.total > 0 && <>
          <div className="wizard-count"><b role="status">{checklist.label}</b><button className="btn btn-ghost" type="button" disabled={pending} onClick={() => visit(1)}>Change</button></div>
          <div className="wizard-bar" aria-hidden="true"><i style={{ width: `${Math.round((checklist.connected / checklist.total) * 100)}%` }} /></div>
        </>}
        <ul className="wizard-connected wizard-checklist">
          {daily.apps.map((id) => <li key={id}>
            <AppMark app={id} /><b>{APP_NAMES[id]}</b>
            {connected.includes(id) ? <small><Icon name="check" size={15} />Connected</small>
              : <button className="btn btn-secondary" type="button" disabled={pending} aria-label={`Connect ${APP_NAMES[id]}`} onClick={() => connect(id)}>Connect</button>}
          </li>)}
          {daily.other.map((name) => <li key={name}>
            <AppMark app="other" /><b>{name}</b><small className="wizard-unsupported">Not supported yet</small>
          </li>)}
        </ul>
        {checklist.complete ? <div className="wizard-actions">
          <button className="btn btn-primary btn-lg" type="button" disabled={pending} onClick={() => transition({ action: "done" }, "/space")}>Go to my space</button>
          {app && <button className="btn btn-secondary btn-lg" type="button" disabled={pending} onClick={() => visit(3, app)}>Try it</button>}
        </div> : skipAsk ? <div className="wizard-skip" role="alert">
          <p><b>{andList(checklist.remaining.map((id) => APP_NAMES[id]))} will be {checklist.remaining.length === 1 ? "a blind spot" : "blind spots"}.</b>{" "}
            What {checklist.remaining.length === 1 ? "it learns" : "they learn"} won&apos;t reach your other agents, and {checklist.remaining.length === 1 ? "it" : "they"} won&apos;t know what you told the rest.
            You can connect {checklist.remaining.length === 1 ? "it" : "them"} anytime from your space.</p>
          <div className="wizard-actions">
            <button className="btn btn-primary" type="button" disabled={pending} onClick={() => transition({ action: "skip" }, "/space")}>Skip anyway</button>
            <button className="btn btn-secondary" type="button" disabled={pending} onClick={() => setSkipAsk(false)}>Keep connecting</button>
          </div>
        </div> : <button className="btn btn-ghost invite-full" type="button" disabled={pending} onClick={() => setSkipAsk(true)}>Skip for now</button>}
      </>}
      {step === 5 && !daily && <>
        <h1 tabIndex={-1} ref={title}>You&apos;re set!</h1>
        <p className="invite-intro">{name === "your app" ? "Your app" : name} can now save and find notes in Spaces.</p>
        <div className="wizard-actions">
          <button className="btn btn-primary btn-lg" type="button" disabled={pending} onClick={() => transition({ action: "done" }, "/space")}>Go to my space</button>
          <button className="btn btn-secondary btn-lg" type="button" disabled={pending} onClick={() => visit(3, app)}>Try it</button>
        </div>
        <div className="wizard-connected">
          {[...new Set([...connected, "claude", "chatgpt", "grok"] as ConnectApp[])].map((id) => <div key={id}>
            <AppMark app={id} /><b>{APP_NAMES[id]}</b>
            {connected.includes(id) ? <small><Icon name="check" size={15} />Connected</small>
              : <button className="btn btn-secondary" type="button" disabled={pending} aria-label={`Connect ${APP_NAMES[id]}`}
                onClick={() => connect(id)}>Connect</button>}
          </div>)}
          <button className="btn btn-ghost" type="button" disabled={pending} onClick={() => visit(1)}>More apps</button>
        </div>
      </>}
      {error && <p className="wizard-wait" role="status">We couldn&apos;t save your progress. Try again.</p>}
    </main>
    <Link className="btn btn-ghost wizard-help" href="/docs">Need help?</Link>
  </div>;
}
