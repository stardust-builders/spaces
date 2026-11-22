"use client";
import Link from "next/link";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { M } from "../Marks";
import { Icon } from "../ui/Icon";
import { CopyButton, CopyField } from "../ui/client";
import type { Act } from "../LiveCheck";
import { MCP_URL } from "@/lib/config";

// One-click links. They carry only the public server URL, never a key or token.
const CLAUDE_LINK = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Spaces&connectorUrl=${encodeURIComponent(MCP_URL)}`;
const CHATGPT_LINK = "https://chatgpt.com/plugins";
const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=spaces&config=${encodeURIComponent(btoa(JSON.stringify({ url: MCP_URL })))}`;
const VSCODE_LINK = `https://vscode.dev/redirect/mcp/install?name=spaces&config=${encodeURIComponent(JSON.stringify({ type: "http", url: MCP_URL }))}`;
const CURSOR_JSON = JSON.stringify({ mcpServers: { spaces: { url: MCP_URL } } }, null, 2);
const CC_CMD = `claude mcp add --transport http --scope user spaces ${MCP_URL}`;
const FIRST_PROMPT = "Check Spaces: what do you know about me? Then remember that I started using Spaces today.";

const Url = () => <CopyField text={MCP_URL} label="Copy URL" ariaLabel="Copy the MCP server URL" />;
const Code = ({ text, label = "Copy" }: { text: string; label?: string }) => (
  <div className="codeblock"><pre>{text}</pre><CopyButton text={text} label={label} /></div>
);
const OneClick = ({ href, children, hint, secondary }: { href: string; children: ReactNode; hint: ReactNode; secondary?: boolean }) => (
  <div className="oneclick">
    <a className={`btn ${secondary ? "btn-secondary" : "btn-primary"}`} href={href} target="_blank" rel="noopener noreferrer">
      {children}<Icon name="external" size={16} />
    </a>
    {hint && <small>{hint}</small>}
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
    <><OneClick href={CLAUDE_LINK} hint="If the form is empty, open the link again.">Add to Claude</OneClick></>,
    <>Click <b>Add</b>, then <b>Connect</b> and sign in to Spaces. If adding manually, copy the URL.<Url /></>,
    <>In a chat, open the <b>+</b> menu → <b>Connectors</b> and turn on <b>Spaces</b>.</>,
  ], manual: <>
    <p>On claude.ai or Claude Desktop: <b>Customize → Connectors → + Add → Custom → Web</b>. Name it <b>Spaces</b>, paste the URL, then click <b>Continue</b> and <b>Add</b>.</p>
  </>, note: <>Claude’s free plan allows one custom connector. On your phone, add Spaces on claude.ai first.</> },

  { id: "chatgpt", name: "ChatGPT", mark: "openai", who: "ChatGPT's", match: /chatgpt|openai/i,
    prompt: `@Spaces ${FIRST_PROMPT}`, promptHint: <>If pasting doesn&apos;t pick it, type <b>@</b>, choose <b>Spaces</b>, then paste the rest.</>, steps: [
    <><OneClick secondary href={CHATGPT_LINK} hint="On the web at chatgpt.com.">Open ChatGPT Plugins</OneClick></>,
    <>Tap <b>+</b> → <b>Add custom MCP server</b>. Name it <b>Spaces</b> and paste the server URL:<Url /></>,
    <>Set <b>Authentication</b> to <b>OAuth</b>, tick <b>I understand and want to continue</b>, click <b>Create as a plugin</b>, and sign in to Spaces.</>,
    <>In a chat, type <b>@Spaces</b> and select it.</>,
  ], note: <>Needs a ChatGPT plan with custom MCP servers. Business, Enterprise and Edu have full access. Pro is read-only and can’t save. Plus may not show the option.</> },

  { id: "grok", name: "Grok", mark: "grok", color: "#111", who: "Grok's", match: /grok|xai/i, steps: [
    <OneClick secondary href="https://grok.com/connectors" hint="On the web at grok.com.">Open Grok connectors</OneClick>,
    <>Click <b>New Connector</b> → <b>Custom</b>, name it <b>Spaces</b>, and paste the server URL.<Url /></>,
    <>Sign in to Spaces with OAuth.</>,
    <>In a chat, ask Grok to use Spaces.</>,
  ], note: <>Works on free Grok. On Business or Enterprise, an admin adds it first in console.x.ai → Connectors.</> },

  { id: "claude-code", name: "Claude Code", mark: "claudecode", color: "#c75a33", who: "Claude Code's", match: /claude\s*code/i, steps: [
    <>In your terminal, run:<Code text={CC_CMD} label="Copy command" /><small className="step-hint"><code className="mono">--scope user</code> makes Spaces available in every project.</small></>,
    <>Start <b>claude</b>, type <b>/mcp</b>, pick <b>spaces</b> → <b>Authenticate</b>, and sign in in the browser. Server URL:<Url /></>,
  ], note: <>If you added Spaces on claude.ai, check <b>/mcp</b> first.</> },

  { id: "cursor", name: "Cursor", mark: "cube", color: "#4a5578", who: "Cursor's", match: /cursor/i, steps: [
    <><OneClick href={CURSOR_LINK} hint="Open this link on the computer with Cursor installed.">Add to Cursor</OneClick></>,
    <>Confirm the install in Cursor. Then click <b>Needs login</b> (or <b>Connect</b>) next to <b>spaces</b> and sign in.</>,
    <>Ask in Cursor&apos;s <b>Agent</b> chat. For manual setup, copy the server URL.<Url /></>,
  ], manual: <>
    <p>Open <b>Cursor Settings → MCP</b> (<b>Tools &amp; MCP</b>) → <b>Add new MCP server</b>, or edit <code className="mono">~/.cursor/mcp.json</code>:</p>
    <Code text={CURSOR_JSON} label="Copy JSON" />
  </> },

  { id: "instinct", name: "Instinct", mark: "plug", who: "Instinct's", match: /instinct/i,
    prompt: "Check Spaces: what do you know about me?", steps: [
    <OneClick href="https://app.instinct.com" hint="Open Instinct on a computer.">Open Instinct</OneClick>,
    <>Go to <b>Settings → MCP connections</b> and add a connection. Name it <b>Spaces</b>, paste the URL, and sign in.<Url /></>,
    <>Text Instinct: “Check Spaces: what do you know about me?”</>,
  ], note: <>Instinct is invite-only and not every account has MCP connections yet.</> },

  { id: "other", name: "Other", mark: "plug", who: "your app’s", steps: [
    <>Add a remote MCP server using <b>Streamable HTTP</b>.<Url /></>,
    <>Choose <b>OAuth</b> and sign in to Spaces. Apps that only accept headers can use an <Link className="morelink" href="/space/settings/keys">access key</Link> with <code className="mono">Authorization: Bearer spc_…</code>.</>,
    <OneClick secondary href={VSCODE_LINK} hint="Confirm the install in VS Code, start the server, and sign in. Use Agent mode in Copilot Chat.">Add to VS Code</OneClick>,
  ] },
];
const ALIAS: Record<string, string> = { vscode: "other", "vs-code": "other", code: "other", claudecode: "claude-code", openai: "chatgpt" };
const tabFromHash = () => { const h = location.hash.slice(1).toLowerCase(); const id = ALIAS[h] ?? h; return AGENTS.some((x) => x.id === id) ? id : null; };

function tabForAgent(name: string, id: string) {
  return (AGENTS.find((app) => app.match?.test(name)) ?? AGENTS.find((app) => app.match?.test(id)) ?? AGENTS[AGENTS.length - 1]).id;
}

/** Per-app setup (tabs), a live "waiting for the first call" row, and a first prompt to try. Deep links: /start#cursor. */
export function ConnectGuide({ activity }: { activity: Act | null }) {
  const [cur, setCur] = useState(AGENTS[0].id);
  const [first, setFirst] = useState<Act["calls"][number] | null>(null);
  const base = useId();
  const index = AGENTS.findIndex((app) => app.id === cur);
  const a = AGENTS[index];
  useEffect(() => {
    const sync = () => { const id = tabFromHash(); if (id) setCur(id); };
    sync();
    addEventListener("hashchange", sync);
    return () => removeEventListener("hashchange", sync);
  }, []);
  const pick = (id: string, focus = false) => {
    setCur(id);
    history.replaceState(null, "", `#${id}`);
    if (focus) {
      const tab = document.getElementById(`${base}-${id}`);
      tab?.scrollIntoView({ block: "nearest" });
      tab?.focus({ preventScroll: true });
    }
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? AGENTS.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    pick(AGENTS[(n + AGENTS.length) % AGENTS.length].id, true);
  };
  const calls = (activity?.calls ?? []).filter((call) => call.ok);
  const hit = first ?? calls.at(-1);
  useEffect(() => {
    if (!first && hit) setFirst(hit);
  }, [first, hit]);

  const connected = new Set([
    ...(activity?.agents ?? []).map((agent) => tabForAgent(agent.name, agent.id)),
    ...calls.map((call) => tabForAgent(call.agent, call.agentId)),
  ]);
  if (hit) connected.add(tabForAgent(hit.agent, hit.agentId));
  const next = [...AGENTS.slice(index + 1), ...AGENTS.slice(0, index + 1)]
    .find((app) => !connected.has(app.id));
  const promptApp = hit ? AGENTS.find((app) => app.id === tabForAgent(hit.agent, hit.agentId))! : a;
  const prompt = promptApp.prompt ?? FIRST_PROMPT;
  const firstPrompt = (
    <section className="prompt-box first-prompt" aria-labelledby={`${base}-fp`}>
      <div className="prompt-h"><b id={`${base}-fp`}>First prompt to try</b></div>
      <div className="say"><code>{prompt}</code><CopyButton text={prompt} label="Copy" ariaLabel="Copy the first prompt" /></div>
      {promptApp.promptHint && <small className="step-hint">{promptApp.promptHint}</small>}
    </section>
  );
  return (
    <div className="connect">
      <div className="agent-picker" role="tablist" aria-label="Choose your app">
        {AGENTS.map((x, i) => (
          <button key={x.id} id={`${base}-${x.id}`} type="button" role="tab" aria-selected={cur === x.id} aria-controls={`${base}-panel`} tabIndex={cur === x.id ? 0 : -1}
            className="agent-tile" onClick={() => pick(x.id)} onKeyDown={(e) => onKey(e, i)}>
            <span className="agent-ic" style={x.color ? { color: x.color } : undefined}><M id={x.mark} size={16} /></span>
            <span>{x.name}</span>
            {connected.has(x.id) && <span className="connected-dot" aria-label="Connected" />}
          </button>
        ))}
      </div>
      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${cur}`} className="connect-panel">
        {hit && (
          <div className="connect-success">
            <p className="wait ok" role="status"><span className="wait-ic"><Icon name="check" size={14} strokeWidth={2.6} /></span><span>Connected — <b>{hit.agent}</b> is using your space</span></p>
            {firstPrompt}
            <div className="connect-actions">
              {next && <button type="button" className="btn btn-secondary" onClick={() => pick(next.id, true)}>Connect another app</button>}
              <Link className="btn btn-ghost" href="/space">Go to your space</Link>
            </div>
          </div>
        )}
        <ol className="steps">
          {a.steps.map((s, i) => <li key={`${cur}-${i}`}><span className="step-n" aria-hidden="true">{i + 1}</span><div className="step-b">{s}</div></li>)}
        </ol>
        {a.manual && <Manual key={cur}>{a.manual}</Manual>}

        {(!hit || !connected.has(cur)) && (
          <p className="wait" role="status"><span className="pulse" aria-hidden="true" /><span>Waiting for {a.who} first call…</span></p>
        )}
        {!hit && (
          <>
            {firstPrompt}
            <Link className="morelink onb-space-link" href="/space">Go to your space <span aria-hidden="true">→</span></Link>
          </>
        )}
        {a.note && <p className="connect-note">{a.note}</p>}
      </div>

    </div>
  );
}
