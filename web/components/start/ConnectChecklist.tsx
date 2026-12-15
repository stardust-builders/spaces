"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAMES, matchApp, type ConnectApp } from "../../../src/connect-apps";

import { ConnectSteps } from "@/lib/connect-steps";
import { GROK_PROMPT, MCP_URL, SPACE_INSTRUCTION } from "@/lib/config";
import { CHAT_LINKS, CHATGPT_CONNECTION_PROMPT, CLAUDE_CODE_SETUP_COMMAND, GROK_BUILD_LINK, LISTING, SETTINGS_LINK } from "@/lib/connect";
import { FIRST_IMPORT, FIRST_RECALL } from "@/lib/import-prompt";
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
 * - Claude and ChatGPT don't use this panel: their rows open the official listing directly (see FinishSheet).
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
  const instruction = <Step title={`Tell ${name} to use Spaces`}>
    <p>{INSTRUCTION_WHERE[app] ?? "In the app's settings, find custom instructions."} Add this line to your existing instructions.</p>
    <blockquote className="connect-quote">{SPACE_INSTRUCTION}</blockquote>
    <CopyButton text={SPACE_INSTRUCTION} label="Copy line" copiedLabel="Copied" className="btn btn-secondary connect-open" ariaLabel="Copy custom instruction" />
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

  if (connected) return <div className="connect-panel">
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

/** Claude and ChatGPT connect through their official listings: one Add button that opens the listing, where the person
 *  chooses Connect and signs in to Spaces. After that, two optional settings live on one page in each app. */
type Listed = "claude" | "chatgpt";
const isListed = (app: ConnectApp): app is Listed => (app === "claude" || app === "chatgpt") && !!LISTING[app];
const FINISH: Record<Listed, { page: string; instruction: string; memory: string; pause?: boolean }> = {
  claude: { page: "Settings → Your Claude", instruction: "Add this to your personal preferences", memory: "Generate memory from chats", pause: true },
  chatgpt: { page: "Settings → Personalization", instruction: "Add this to your custom instructions", memory: "Reference saved memories" },
};
type Done = { instruction?: boolean; memory?: boolean };
const doneKey = (app: Listed) => `spaces.finish.${app}`;
function readDone(app: Listed): Done {
  try { return JSON.parse(localStorage.getItem(doneKey(app)) ?? "{}") as Done; } catch { return {}; }
}

/** "Finish setup": the two recommended, optional settings for a connected app, in a sheet (bottom sheet on phones).
 *  Ticks are a per-browser convenience; nothing here is required or tracked. */
function FinishSheet({ app, done, onDone, onClose }: { app: Listed; done: Done; onDone: (d: Done) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const name = APP_NAMES[app];
  const f = FINISH[app];
  useEffect(() => { ref.current?.showModal(); }, []);
  const tick = (key: keyof Done) => onDone({ ...done, [key]: !done[key] });
  const task = (key: keyof Done, title: string, body: ReactNode) => <li className={done[key] ? "is-done" : undefined}>
    <label className="finish-check"><input type="checkbox" checked={!!done[key]} onChange={() => tick(key)} /><span aria-hidden="true"><Icon name="check" size={13} /></span>
      <b>{title}</b></label>
    {!done[key] && <div className="finish-body">{body}</div>}
  </li>;
  return <dialog ref={ref} className="finish-sheet" aria-labelledby="finish-title" onClose={onClose}
    onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}>
    <div className="finish-inner">
      <span className="finish-grab" aria-hidden="true" />
      <div className="finish-head"><span className="checklist-tile"><AppMark app={app} /></span><span className="finish-tag">Recommended · optional</span>
        <button type="button" className="finish-x" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" size={16} /></button></div>
      <h2 id="finish-title">Make {name} use Spaces every time</h2>
      <p className="finish-sub">Both are on one page: <b>{f.page}</b></p>
      <ol className="finish-tasks">
        {task("instruction", f.instruction, <div className="finish-quote">
          <p>{SPACE_INSTRUCTION}</p>
          <CopyButton text={SPACE_INSTRUCTION} label="Copy" copiedLabel="Copied" className="btn btn-secondary btn-sm" ariaLabel="Copy custom instruction" />
        </div>)}
        {task("memory", `Turn off ${name}’s own memory`, <>
          <p className="finish-label">Switch this off:</p>
          <div className="finish-switch"><span>{f.memory}</span><i aria-hidden="true" /></div>
          <p className="finish-note">{f.pause && <>Choose <b>Pause</b>. </>}Do it after your first Spaces chat, so {name} can bring over what it already remembers.</p>
        </>)}
      </ol>
      <a className="btn btn-primary btn-lg finish-open" href={SETTINGS_LINK[app]} target="_blank" rel="noopener noreferrer">Open {name} settings<Icon name="external" size={15} /></a>
      <button type="button" className="btn btn-ghost finish-later" onClick={() => ref.current?.close()}>Later</button>
    </div>
  </dialog>;
}

/** Where each app keeps its custom instructions (phone browser and desktop alike). */
const INSTRUCTION_WHERE: Partial<Record<ConnectApp, string>> = {
  claude: "In Claude, open Settings → Your Claude (Profile in some versions) and find your personal preferences.",
  chatgpt: "In ChatGPT, open Settings → Personalization → Custom instructions.",
  grok: "In Grok, open Settings → Customize → Custom Instructions.",
};

/**
 * The connect screen: one row per app, each with that app's own way to add Spaces (no universal prompt). Rows tick as
 * apps connect. The guide stays available so setup and import can be resumed after leaving the page.
 * Signup shows the apps the person picked with progress; from inside the space it lists every supported app.
 */
export function ConnectChecklist({ apps, other, connected: initial, fromAgents, focus, email }: {
  apps: readonly ConnectApp[]; other: string[]; connected: ConnectApp[]; fromAgents: boolean; focus?: ConnectApp; email?: string | null;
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
  const [opened, setOpened] = useState<ConnectApp[]>([]);
  const [sheet, setSheet] = useState<Listed | null>(null);
  const [done, setDone] = useState<Partial<Record<Listed, Done>>>({});
  useEffect(() => { setDone({ claude: readDone("claude"), chatgpt: readDone("chatgpt") }); }, []);
  const saveDone = (app: Listed, d: Done) => {
    setDone((was) => ({ ...was, [app]: d }));
    try { localStorage.setItem(doneKey(app), JSON.stringify(d)); } catch { /* per-browser convenience only */ }
  };
  const done_ = (app: Listed): Done => done[app] ?? {};
  // On signup, start with an app the user can import from now, or the first app they picked.
  const [open, setOpen] = useState<ConnectApp | null>(() => {
    if (focus && apps.includes(focus)) return focus;
    return fromAgents ? null : apps.find(app => initial.includes(app)) ?? apps[0] ?? null;
  });

  // ?app= (from a blind-spot link): bring that app's row into view.
  useEffect(() => { if (focus) document.getElementById(`connect-${focus}`)?.scrollIntoView({ block: "center" }); }, [focus]);

  // Poll every connected app; each row ticks on its own.
  useEffect(() => {
    if (complete) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let checking = false;
    async function check() {
      if (checking || abort.signal.aborted) return;
      clearTimeout(timer);
      checking = true;
      try {
        const r = await fetch("/api/onboard/connection?app=all", { signal: abort.signal, cache: "no-store" });
        if (r.ok) {
          const { apps: now } = await r.json() as { apps: ConnectApp[] };
          if (!abort.signal.aborted) setLive((was) => now.length === was.length && now.every((a) => was.includes(a)) ? was : now);
        }
      } catch { /* keep watching through brief network drops */ } finally {
        checking = false;
        if (!abort.signal.aborted) timer = setTimeout(check, document.hidden ? 6000 : 2000);
      }
    }
    const checkOnReturn = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", checkOnReturn);
    window.addEventListener("pageshow", checkOnReturn);
    timer = setTimeout(check, 1500);
    return () => {
      abort.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkOnReturn);
      window.removeEventListener("pageshow", checkOnReturn);
    };
  }, [complete]);

  const hasConnection = live.length > 0;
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
      const progress = await r.json() as { done_at?: string; skipped_at?: string };
      if (complete ? !progress.done_at : !progress.skipped_at) {
        window.location.reload();
        return;
      }
      window.location.assign("/space");
    } catch {
      setPending(false);
      toast("We couldn't save that. Try again.", true);
    }
  }

  const title = fromAgents ? "Connect an agent" : any ? "Bring your context into Spaces" : "Connect your agents";
  return <div className="invite-shell wizard">
    <header className="invite-header">
      <Link className="invite-logo" href="/"><SpacesMark size={22} /><span>Spaces</span></Link>
      {fromAgents && <Link className="wizard-skip-link" href="/space/agents">Cancel</Link>}
    </header>
    <main className="invite-card wizard-card checklist" id="main">
      <h1>{title}</h1>
      <p className="invite-intro">{!fromAgents && any
        ? total ? `You have ${plural(total, "saved note")}. Try asking a connected app about your work.`
          : "Use the import prompt to bring over a few things an app already knows about your work."
        : "Add Spaces to each AI app you use, so they all share one memory."}</p>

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
          if (isListed(app)) {
            const waiting = app === "claude" && !done && opened.includes(app);
            const left = 2 - Number(!!done_(app).instruction) - Number(!!done_(app).memory);
            return <li key={app} id={`connect-${app}`} className={`connect-row ${done ? "is-on" : "is-waiting"}${focus === app && !done ? " is-focus" : ""}`}>
              <div className="connect-row-head">
                <span className="checklist-tile"><AppMark app={app} />{done && <em className="checklist-badge" aria-hidden="true"><Icon name="check" size={10} /></em>}</span>
                <span className="grow">
                  <b>{APP_NAMES[app]}</b>
                  {done ? <small className="is-on">Connected{haul?.byApp[app] ? <span className="connect-notes">
                    <span className="checklist-sep" aria-hidden="true">·</span>{plural(haul.byApp[app]!, "note")}</span> : null}</small>
                    : app === "chatgpt" ? <small>Send a message to connect</small>
                    : waiting ? <small className="connect-wait"><span className="connect-dot" aria-hidden="true" />Waiting for sign-in…</small>
                    : <small>{app === "claude" ? "Official plugin" : "Official app"}</small>}
                </span>
                {done ? left > 0 ? <button type="button" className="btn btn-sm connect-finish" onClick={() => setSheet(app)}
                  aria-label={`Finish setup for ${APP_NAMES[app]}, ${left} recommended`}>Finish setup<span className="count" aria-hidden="true">{left}</span></button>
                  : <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSheet(app)}>Settings</button>
                  : <a className={`btn ${waiting ? "btn-secondary" : "btn-primary"} btn-sm connect-add`} href={LISTING[app]!} {...(app === "claude" ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                    aria-label={`${waiting ? "Reopen" : "Add Spaces to"} ${APP_NAMES[app]}`}
                    onClick={app === "claude" ? () => setOpened([app]) : undefined}>{waiting ? "Reopen" : <>Add<Icon name="external" size={14} /></>}</a>}
              </div>
              {!done && app === "chatgpt" && <div className="connect-panel">
                <p><b>1.</b> Add Spaces in ChatGPT and sign in{email ? <> with <b>{email}</b></> : null}.</p>
                <p><b>2.</b> Select <b>Spaces</b> in a ChatGPT chat and send this message. This page updates when ChatGPT checks your space.</p>
                <CopyButton text={CHATGPT_CONNECTION_PROMPT} label="Copy message" className="btn btn-secondary connect-open" />
              </div>}
            </li>;
          }
          return <li key={app} id={`connect-${app}`} className={`connect-row ${done ? "is-on" : "is-waiting"}${focus === app && !done ? " is-focus" : ""}`}>
            <div className="connect-row-head">
              <span className="checklist-tile"><AppMark app={app} /></span>
              <span className="grow">
                <b>{APP_NAMES[app]}</b>
                {done ? <small className="is-on">Connected{haul?.byApp[app] ? <>
                  <span className="checklist-sep" aria-hidden="true">·</span>{plural(haul.byApp[app]!, "note")}</> : null}</small> : null}
              </span>
              <button type="button" className={`btn ${open === app || done ? "btn-secondary" : "btn-primary"} btn-sm connect-row-toggle`}
                aria-expanded={open === app} aria-controls={`connect-${app}-panel`} aria-label={`${done ? "Next steps for" : "Connect"} ${APP_NAMES[app]}`}
                onClick={() => setOpen(open === app ? null : app)}>{done ? "Next steps" : "Connect"}<Icon name="chevronDown" size={14} /></button>
            </div>
            {open === app && <div id={`connect-${app}-panel`}><ConnectPanel app={app} email={email} connected={done} imported={!!haul?.byApp[app]} /></div>}
          </li>;
        })}
        {other.filter((name) => !fromAgents || matchApp(name) !== "gemini").map((name) => <li key={name} className="connect-row">
          <div className="connect-row-head">
            <span className="checklist-tile"><AppMark app="other" /></span><span className="grow"><b>{name}</b></span>{matchApp(name) === "gemini" ? <Link className="btn btn-secondary btn-sm" href="/connect?app=gemini">Connect separately</Link> : <small className="wizard-unsupported">Not supported yet</small>}
          </div>
        </li>)}
      </ul>

      {sheet && <FinishSheet app={sheet} done={done_(sheet)} onDone={(d) => saveDone(sheet, d)} onClose={() => setSheet(null)} />}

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
