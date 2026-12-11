"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { APP_NAMES, matchApp, type ConnectApp } from "../../../src/connect-apps";

import { ConnectSteps } from "@/lib/connect-steps";
import { GROK_PROMPT, MCP_URL, SPACE_INSTRUCTION } from "@/lib/config";
import { CHATGPT_LINK, CLAUDE_CODE_SETUP_COMMAND, CLAUDE_LINK, CHAT_LINKS, GROK_BUILD_LINK } from "@/lib/connect";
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

/** Phones (most of our people) can't follow a desktop deep link: tapping claude.ai or chatgpt.com opens the app at its
 *  home screen. Decided after mount so the server render is the desktop version. */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    setPhone(/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || matchMedia("(pointer: coarse) and (max-width: 820px)").matches);
  }, []);
  return phone;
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
 * - Claude: a link that opens Claude's add-connector form with Spaces filled in. The Claude app can't add connectors,
 *   so on a phone the link is pasted into the browser's address bar (a tapped link would open the app instead).
 * - ChatGPT: custom MCP apps can only be added on chatgpt.com, so phones paste its link into the browser too.
 * - Grok: the main Grok adds Spaces itself from a chat message, on any device, also for the person's other Grok agents.
 * Every app hands off to Spaces sign-in, then offers the custom instruction and the import prompt.
 */
function ConnectPanel({ app, phone, email, connected, imported }: { app: ConnectApp; phone: boolean; email?: string | null; connected: boolean; imported: boolean }) {
  const toast = useToast();
  const name = APP_NAMES[app];
  const browser = <>Open Safari or Chrome and paste it in the address bar, <b>not</b> in the {name} app.</>;
  const appNote = <p className="connect-panel-note">The {name} app can&apos;t add Spaces, so do this once in your phone&apos;s browser. After that, Spaces works in the {name} app too.</p>;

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

  if (app === "claude") return <div className="connect-panel">
    {phone && appNote}
    <ol className="manual-steps">
      {phone ? <>
        <Step title="Copy the setup link"><CopyButton text={CLAUDE_LINK} label="Copy setup link" copiedLabel="Copied" className="btn btn-primary connect-open" /></Step>
        <Step title="Open it in your browser"><p>{browser} Sign in to Claude if asked. Claude opens with Spaces filled in. Choose <b>Add</b>.</p></Step>
      </> : <Step title="Add Spaces to Claude">{ext(CLAUDE_LINK, "Add to Claude")}<p>Claude opens with Spaces filled in. Choose <b>Add</b>.</p></Step>}
      {signIn(<>Choose <b>Connect</b>.</>)}
    </ol>
    <OptionalSteps>{instruction}{importStep}</OptionalSteps>
  </div>;

  if (app === "chatgpt") return <div className="connect-panel">
    {phone && appNote}
    <ol className="manual-steps">
      {phone ? <>
        <Step title="Copy the ChatGPT link"><CopyButton text={CHATGPT_LINK} label="Copy ChatGPT link" copiedLabel="Copied" className="btn btn-primary connect-open" /></Step>
        <Step title="Open it in your browser"><p>{browser} Sign in to ChatGPT if asked, then choose <b>+</b> and <b>Add custom MCP server</b>.</p></Step>
      </> : <Step title="Open ChatGPT">{ext(CHATGPT_LINK, "Open ChatGPT", true, () => {
        navigator.clipboard?.writeText(MCP_URL).then(() => toast("Spaces link copied. Paste it in ChatGPT."), () => {});
      })}<p>In <b>Plugins</b>, choose <b>+</b>, then <b>Add custom MCP server</b>.</p></Step>}
      <Step title="Fill in the form">
        <div className="manual-form">
          <div className="manual-field"><span>Name</span><CopyField text="Spaces" ariaLabel="Copy name" /></div>
          <div className="manual-field is-wrap"><span>Server URL</span><CopyField text={MCP_URL} ariaLabel="Copy server URL" /></div>
        </div>
        <p className="manual-note">Authentication: <b>OAuth</b>. Tick the box to trust the app.</p>
      </Step>
      {signIn(<>Choose <b>Create</b>.</>)}
    </ol>
    <small className="connect-panel-fallback">Also works in Codex.</small>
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
  const phone = usePhone();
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
              <button type="button" className={`btn ${open === app || done ? "btn-secondary" : "btn-primary"} btn-sm connect-row-toggle`}
                aria-expanded={open === app} aria-controls={`connect-${app}-panel`} aria-label={`${done ? "Next steps for" : "Connect"} ${APP_NAMES[app]}`}
                onClick={() => setOpen(open === app ? null : app)}>{done ? "Next steps" : "Connect"}<Icon name="chevronDown" size={14} /></button>
            </div>
            {open === app && <div id={`connect-${app}-panel`}><ConnectPanel app={app} phone={phone} email={email} connected={done} imported={!!haul?.byApp[app]} /></div>}
          </li>;
        })}
        {other.filter((name) => !fromAgents || matchApp(name) !== "gemini").map((name) => <li key={name} className="connect-row">
          <div className="connect-row-head">
            <span className="checklist-tile"><AppMark app="other" /></span><span className="grow"><b>{name}</b></span>{matchApp(name) === "gemini" ? <Link className="btn btn-secondary btn-sm" href="/connect?app=gemini">Connect separately</Link> : <small className="wizard-unsupported">Not supported yet</small>}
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
