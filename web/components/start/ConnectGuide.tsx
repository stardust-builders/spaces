"use client";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { M } from "../Marks";
import { Icon } from "../ui/Icon";
import { CopyButton, CopyField } from "../ui/client";
import { MCP_URL, SETUP_PROMPT } from "@/lib/config";

const CURSOR_JSON = JSON.stringify({ mcpServers: { spaces: { url: MCP_URL } } }, null, 2);
const CC_CMD = `claude mcp add --transport http spaces ${MCP_URL}`;

const Url = () => <CopyField text={MCP_URL} label="Copy URL" ariaLabel="Copy the MCP server URL" />;
const Code = ({ text, label = "Copy" }: { text: string; label?: string }) => (
  <div className="codeblock"><pre>{text}</pre><CopyButton text={text} label={label} /></div>
);

type Agent = { id: string; name: string; mark: string; color?: string; steps: ReactNode[]; note?: ReactNode };
const AGENTS: Agent[] = [
  { id: "chatgpt", name: "ChatGPT", mark: "openai", steps: [
    <>Open <b>Settings → Apps → Advanced settings</b> and turn on <b>Developer mode</b>.</>,
    <>Choose <b>Create app</b>. Name it <b>Spaces</b> and paste the MCP server URL:<Url /></>,
    <>Set <b>Authentication</b> to <b>OAuth</b>, click <b>Create</b>, then sign in to Spaces when ChatGPT asks.</>,
  ], note: <>In ChatGPT desktop or any app with a custom MCP form, pick <b>Streamable HTTP</b> (not STDIO), paste the URL and choose <b>OAuth</b>.</> },
  { id: "claude", name: "Claude", mark: "claude", color: "#c75a33", steps: [
    <>On claude.ai open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</>,
    <>Name it <b>Spaces</b> and paste the URL:<Url /></>,
    <>Click <b>Connect</b> and sign in to Spaces. Turn the connector on in any chat from the tools menu.</>,
  ] },
  { id: "claude-code", name: "Claude Code", mark: "claudecode", color: "#c75a33", steps: [
    <>In your terminal, run:<Code text={CC_CMD} /></>,
    <>Start <b>claude</b>, type <b>/mcp</b>, pick <b>spaces</b> and sign in in the browser window that opens.</>,
  ] },
  { id: "cursor", name: "Cursor", mark: "cube", color: "#4a5578", steps: [
    <>Open <b>Cursor Settings → MCP</b> and choose <b>Add new MCP server</b> (or edit <code className="mono">~/.cursor/mcp.json</code>).</>,
    <>Add this:<Code text={CURSOR_JSON} label="Copy JSON" /></>,
    <>Cursor shows <b>Needs login</b> next to spaces: click it and sign in.</>,
  ] },
  { id: "grok", name: "Grok", mark: "grok", steps: [
    <>In Grok, open the <b>connectors</b> (custom MCP) settings and add a new connector.</>,
    <>Paste the URL and choose <b>OAuth</b> for authentication:<Url /></>,
    <>Save, then sign in to Spaces when asked.</>,
  ] },
  { id: "other", name: "Other (MCP)", mark: "plug", steps: [
    <>Add a remote MCP server. Transport: <b>Streamable HTTP</b>. URL:<Url /></>,
    <>Authentication: <b>OAuth</b>. Apps that only take a header can use an access key instead (<b>Settings → Access keys</b>) as <code className="mono">Authorization: Bearer spc_…</code>.</>,
  ] },
];

/** Per-agent setup instructions (tabs) + the "let your agent do it" prompt. */
export function ConnectGuide() {
  const [cur, setCur] = useState(AGENTS[0].id);
  const base = useId();
  const a = AGENTS.find((x) => x.id === cur)!;
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const t = AGENTS[(n + AGENTS.length) % AGENTS.length];
    setCur(t.id);
    document.getElementById(`${base}-${t.id}`)?.focus();
  };
  return (
    <div className="connect">
      <div className="agent-picker" role="tablist" aria-label="Choose your app">
        {AGENTS.map((x, i) => (
          <button key={x.id} id={`${base}-${x.id}`} type="button" role="tab" aria-selected={cur === x.id} aria-controls={`${base}-panel`} tabIndex={cur === x.id ? 0 : -1}
            className="agent-tile" onClick={() => setCur(x.id)} onKeyDown={(e) => onKey(e, i)}>
            <span className="agent-ic" style={x.color ? { color: x.color } : undefined}><M id={x.mark} size={16} /></span>
            <span>{x.name}</span>
          </button>
        ))}
      </div>
      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${cur}`} className="connect-panel">
        <ol className="steps">
          {a.steps.map((s, i) => <li key={i}><span className="step-n" aria-hidden="true">{i + 1}</span><div className="step-b">{s}</div></li>)}
        </ol>
        {a.note && <p className="connect-note"><Icon name="info" size={16} /><span>{a.note}</span></p>}
      </div>
      <section className="prompt-box" aria-labelledby={`${base}-pr`}>
        <div className="prompt-h"><Icon name="sparkle" size={16} /><span className="grow"><b id={`${base}-pr`}>Or let your agent set it up</b><small>Paste this into Claude Code, Cursor or any agent that can add MCP servers.</small></span></div>
        <Code text={SETUP_PROMPT} label="Copy prompt" />
      </section>
    </div>
  );
}
