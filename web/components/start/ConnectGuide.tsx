"use client";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { M } from "../Marks";
import { Icon } from "../ui/Icon";
import { CopyButton, CopyField } from "../ui/client";
import type { Act } from "../LiveCheck";
import { MCP_URL, SETUP_PROMPT } from "@/lib/config";

// One-click links. They carry only the public server URL, never a key or token.
const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
const CHATGPT_LINK = "https://chatgpt.com/plugins";
const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=spaces&config=${encodeURIComponent(btoa(JSON.stringify({ url: MCP_URL })))}`;
const VSCODE_LINK = `https://vscode.dev/redirect/mcp/install?name=spaces&config=${encodeURIComponent(JSON.stringify({ type: "http", url: MCP_URL }))}`;
const CURSOR_JSON = JSON.stringify({ mcpServers: { spaces: { url: MCP_URL } } }, null, 2);
const CC_CMD = `claude mcp add --transport http --scope user spaces ${MCP_URL}`;
const VSCODE_CMD = `code --add-mcp '${JSON.stringify({ name: "spaces", type: "http", url: MCP_URL })}'`;
const FIRST_PROMPT = "Check Spaces: what do you know about me? Then remember that I started using Spaces today.";

const Url = () => <CopyField text={MCP_URL} label="Copy URL" ariaLabel="Copy the MCP server URL" />;
const Code = ({ text, label = "Copy" }: { text: string; label?: string }) => (
  <div className="codeblock"><pre>{text}</pre><CopyButton text={text} label={label} /></div>
);
const OneClick = ({ href, children, hint, secondary }: { href: string; children: ReactNode; hint: ReactNode; secondary?: boolean }) => (
  <div className="oneclick">
    <a className={`btn ${secondary ? "btn-secondary" : "btn-primary"} btn-lg btn-block`} href={href} target="_blank" rel="noopener noreferrer">
      {children}<Icon name="external" size={16} />
    </a>
    <small>{hint}</small>
  </div>
);
const Manual = ({ children }: { children: ReactNode }) => (
  <details className="disclose manual">
    <summary><Icon name="chevronRight" size={14} />Set it up by hand instead</summary>
    <div className="manual-b">{children}</div>
  </details>
);

type Agent = {
  id: string; name: string; mark: string; color?: string;
  /** Who we wait for in the status row ("Waiting for Claude's first call…"). */
  who: string;
  /** Matches the agent label /api/activity reports for this client. */
  match?: RegExp;
  prompt?: string; promptHint?: ReactNode;
  steps: ReactNode[]; manual?: ReactNode; note?: ReactNode;
};
const AGENTS: Agent[] = [
  { id: "claude", name: "Claude", mark: "claude", color: "#c75a33", who: "Claude's", match: /claude(?!\s*code)/i, steps: [
    <><OneClick href={CLAUDE_LINK} hint="Opens claude.ai with Spaces filled in. If the form opens empty, tap the button again.">Add to Claude</OneClick></>,
    <>Keep the detected sign-in option and click <b>Add</b>. Then click <b>Connect</b> and sign in to Spaces with the code we email you.</>,
    <>In a chat, open the <b>+</b> menu → <b>Connectors</b> and turn on <b>Spaces</b>.</>,
  ], manual: <>
    <p>On claude.ai or Claude Desktop: <b>Customize → Connectors → + Add → Custom → Web</b>. Name it <b>Spaces</b>, paste the URL, then <b>Continue</b> and <b>Add</b>:</p>
    <Url />
  </>, note: <>Phone app: you can&apos;t add connectors inside it. Add Spaces once on claude.ai (your phone&apos;s browser works) and it shows up in the app. The free plan allows one custom connector.</> },

  { id: "chatgpt", name: "ChatGPT", mark: "openai", who: "ChatGPT's", match: /chatgpt|openai/i,
    prompt: `@Spaces ${FIRST_PROMPT}`, promptHint: <>If pasting doesn&apos;t pick it, type <b>@</b>, choose <b>Spaces</b>, then paste the rest.</>, steps: [
    <><OneClick secondary href={CHATGPT_LINK} hint="Opens the Plugins page on chatgpt.com (on the web, not the app).">Open ChatGPT Plugins</OneClick></>,
    <>Tap <b>+</b> → <b>Add custom MCP server</b>. Name it <b>Spaces</b> and paste the server URL:<Url /></>,
    <>Set <b>Authentication</b> to <b>OAuth</b>, tick <b>I understand and want to continue</b>, click <b>Create as a plugin</b>, and sign in to Spaces.</>,
    <>In a chat, type <b>@</b> and pick <b>Spaces</b>.</>,
  ], note: <>Custom MCP servers need a plan that allows them (Pro, Business, Enterprise or Edu). On Pro, ChatGPT may allow only read actions, so saving notes can be limited. Older accounts: <b>Settings → Apps → Advanced settings → Developer mode → Create app</b>, same fields. Transport, if asked: <b>Streamable HTTP</b>.</> },

  { id: "claude-code", name: "Claude Code", mark: "claudecode", color: "#c75a33", who: "Claude Code's", match: /claude\s*code/i, steps: [
    <>In your terminal, run:<Code text={CC_CMD} label="Copy command" /><small className="step-hint"><code className="mono">--scope user</code> makes Spaces available in every project.</small></>,
    <>Start <b>claude</b>, type <b>/mcp</b>, pick <b>spaces</b> → <b>Authenticate</b>, and sign in in the browser.</>,
  ], note: <>Already added Spaces on claude.ai? If Claude Code is logged in with the same Claude account, Spaces may already be listed under claude.ai connectors in <b>/mcp</b>.</> },

  { id: "cursor", name: "Cursor", mark: "cube", color: "#4a5578", who: "Cursor's", match: /cursor/i, steps: [
    <><OneClick href={CURSOR_LINK} hint="Needs Cursor installed on this computer. On your phone? Open this page on that computer.">Add to Cursor</OneClick></>,
    <>Confirm the install in Cursor. Then click <b>Needs login</b> (or <b>Connect</b>) next to <b>spaces</b> and sign in.</>,
    <>Ask in Cursor&apos;s <b>Agent</b> chat.</>,
  ], manual: <>
    <p>Open <b>Cursor Settings → MCP</b> (<b>Tools &amp; MCP</b>) → <b>Add new MCP server</b>, or edit <code className="mono">~/.cursor/mcp.json</code>:</p>
    <Code text={CURSOR_JSON} label="Copy JSON" />
  </> },

  { id: "vscode", name: "VS Code", mark: "vscode", color: "#2f6fb0", who: "VS Code's", match: /vs\s*code|copilot|visual studio/i, steps: [
    <><OneClick href={VSCODE_LINK} hint="Needs VS Code with GitHub Copilot on this computer.">Add to VS Code</OneClick></>,
    <>Click <b>Install</b> in VS Code. When it asks, <b>Start</b> the server and sign in to Spaces.</>,
    <>Open <b>Copilot Chat</b> and switch to <b>Agent</b> mode.</>,
  ], manual: <>
    <p>Command Palette → <b>MCP: Add Server</b> → <b>HTTP</b> → paste the URL → name it <b>spaces</b> → <b>Global</b>:</p>
    <Url />
    <p>Or run:</p>
    <Code text={VSCODE_CMD} label="Copy command" />
  </> },

  { id: "other", name: "Other", mark: "plug", who: "your agent's", steps: [
    <>Add a remote MCP server. Transport: <b>Streamable HTTP</b>. URL:<Url /></>,
    <>Authentication: <b>OAuth</b>, then sign in to Spaces. Apps that only take a header can use an access key instead (<b>Settings → Access keys</b>) as <code className="mono">Authorization: Bearer spc_…</code>.</>,
  ], note: <><b>Grok:</b> open its connectors (custom MCP) settings, add a connector with this URL and <b>OAuth</b>, then sign in.</> },
];
const ALIAS: Record<string, string> = { grok: "other", "vs-code": "vscode", code: "vscode", claudecode: "claude-code", openai: "chatgpt" };
const tabFromHash = () => { const h = location.hash.slice(1).toLowerCase(); const id = ALIAS[h] ?? h; return AGENTS.some((x) => x.id === id) ? id : null; };

/** Agent calls newer than `since` (allowing 60 s of clock skew); prefer one from the chosen client. */
function firstCall(a: Act | null, since: number, match?: RegExp) {
  const fresh = (a?.calls ?? []).filter((c) => Date.parse(c.at) >= since - 60e3);
  return (match && fresh.find((c) => match.test(c.agent))) || fresh[0] || null;
}

/** Per-app setup (tabs), a live "waiting for the first call" row, and a first prompt to try. Deep links: /start#cursor. */
export function ConnectGuide({ activity }: { activity: Act | null }) {
  const [cur, setCur] = useState(AGENTS[0].id);
  const [since] = useState(() => Date.now());
  const base = useId();
  const a = AGENTS.find((x) => x.id === cur)!;
  useEffect(() => {
    const sync = () => { const id = tabFromHash(); if (id) setCur(id); };
    sync();
    addEventListener("hashchange", sync);
    return () => removeEventListener("hashchange", sync);
  }, []);
  const pick = (id: string, focus = false) => {
    setCur(id);
    history.replaceState(null, "", `#${id}`);
    if (focus) document.getElementById(`${base}-${id}`)?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? AGENTS.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    pick(AGENTS[(n + AGENTS.length) % AGENTS.length].id, true);
  };
  const hit = firstCall(activity, since, a.match);
  const prompt = a.prompt ?? FIRST_PROMPT;
  return (
    <div className="connect">
      <div className="agent-picker" role="tablist" aria-label="Choose your app">
        {AGENTS.map((x, i) => (
          <button key={x.id} id={`${base}-${x.id}`} type="button" role="tab" aria-selected={cur === x.id} aria-controls={`${base}-panel`} tabIndex={cur === x.id ? 0 : -1}
            className="agent-tile" onClick={() => pick(x.id)} onKeyDown={(e) => onKey(e, i)}>
            <span className="agent-ic" style={x.color ? { color: x.color } : undefined}><M id={x.mark} size={16} /></span>
            <span>{x.name}</span>
          </button>
        ))}
      </div>
      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${cur}`} className="connect-panel">
        <ol className="steps">
          {a.steps.map((s, i) => <li key={`${cur}-${i}`}><span className="step-n" aria-hidden="true">{i + 1}</span><div className="step-b">{s}</div></li>)}
        </ol>
        {a.manual && <Manual key={cur}>{a.manual}</Manual>}

        <p className={`wait${hit ? " ok" : ""}`} role="status">
          {hit
            ? <><span className="wait-ic"><Icon name="check" size={14} strokeWidth={2.6} /></span><span>Connected — <b>{hit.agent}</b> just called Spaces</span></>
            : <><span className="pulse" aria-hidden="true" /><span>Waiting for {a.who} first call…</span></>}
        </p>

        <section className="prompt-box first-prompt" aria-labelledby={`${base}-fp`}>
          <div className="prompt-h"><Icon name="sparkle" size={16} /><span className="grow"><b id={`${base}-fp`}>First prompt to try</b><small>Paste it into {a.id === "other" ? "your agent" : a.name} to see it use Spaces.</small></span></div>
          <div className="say"><code>{prompt}</code><CopyButton text={prompt} label="Copy" ariaLabel="Copy the first prompt" /></div>
          {a.promptHint && <small className="step-hint">{a.promptHint}</small>}
        </section>
        {a.note && <p className="connect-note"><Icon name="info" size={16} /><span>{a.note}</span></p>}
      </div>

      <details className="disclose setup-prompt">
        <summary><Icon name="chevronRight" size={14} />Or let your agent set it up</summary>
        <p className="mut sm">Paste this into Claude Code, Cursor or any agent that can add MCP servers.</p>
        <Code text={SETUP_PROMPT} label="Copy prompt" />
      </details>
    </div>
  );
}
