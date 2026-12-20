/**
 * Agent clients for the handoff benchmark: real Claude Code and Codex CLIs, each in an isolated sandbox with only the
 * local Spaces MCP server (or none), plus a scripted client that calls MCP directly for free plumbing checks.
 * Every call to runTurn() is one fresh, single-message chat: the fixtures model each writer session as a standalone
 * message, and each reader arm as a new chat.
 */
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, appendFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Session, type Turn } from "../lib/claude.js";

export type ClientId = "claude-code" | "codex" | "scripted";
export const CLIENTS: ClientId[] = ["claude-code", "codex", "scripted"];

export function clientId(s: string): ClientId {
  const v = s.trim().toLowerCase();
  if (v === "claude" || v === "claude-code") return "claude-code";
  if (v === "codex") return "codex";
  if (v === "scripted") return "scripted";
  throw new Error(`unknown client "${s}" (use claude, codex or scripted)`);
}

export interface AgentTurn {
  ok: boolean; error?: string;
  /** Everything the user saw in this turn. */
  answer: string;
  /** Input tokens including cached ones; output tokens; list-price USD when the client reports it (Claude only). */
  tokensIn: number; tokensOut: number; usd: number;
  /** Wall-clock seconds for the turn, including process start-up, the same way for every client. */
  seconds: number; attempts: number;
}

export interface ConvOpts {
  client: ClientId; role: "writer" | "reader";
  /** Claude model alias (default sonnet) or Codex model (default: the CLI's own default). */
  model?: string;
  mcp: { url: string; bearer: string } | null;
  instructions: string; rawPath?: string; timeoutMs?: number;
}


const raw = (path: string | undefined, line: unknown) => {
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, (typeof line === "string" ? line : JSON.stringify(line)) + "\n");
};

export function runTurn(o: ConvOpts, message: string): Promise<AgentTurn> {
  if (o.client === "claude-code") return claudeTurn(o, message);
  if (o.client === "codex") return codexTurn(o, message);
  return scriptedTurn(o, message);
}

// ---------- Claude Code ----------

export const shownText = (t: Turn) => t.events.filter((e) => e.kind === "text").map((e) => (e as { text: string }).text).join("\n\n") || t.result;

/** lib/claude.ts Session: empty cwd, private config dir, only the Spaces MCP server (or none), no file/web/shell tools. */
async function claudeTurn(o: ConvOpts, message: string): Promise<AgentTurn> {
  const start = Date.now();
  const session = new Session(o.model ?? "sonnet", o.mcp?.url ?? null, o.mcp?.bearer ?? null, o.rawPath,
    { appendSystemPrompt: o.instructions, mcp: !!o.mcp, tools: o.mcp ? undefined : [], maxTurns: 16, ephemeral: true });
  try {
    const t = await session.send(message, o.timeoutMs ?? 240_000);
    const u = t.usage ?? {};
    const answer = shownText(t);
    return {
      ok: t.ok && !!t.usage && answer.length > 0,
      error: !t.ok ? `claude: ${t.error}` : !t.usage ? "claude: missing usage" : answer ? undefined : "claude: empty answer",
      answer, tokensIn: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      tokensOut: u.output_tokens ?? 0, usd: t.costUsd ?? 0, seconds: (Date.now() - start) / 1000, attempts: t.attempts,
    };
  } finally { session.cleanup(); }
}

// ---------- Codex ----------

/** Codex features that reach outside the chat (shell, browser, apps, plugins, sub-agents). Spaces must be the only tool. */
const CODEX_OFF = ["shell_tool", "unified_exec", "apps", "plugins", "multi_agent", "browser_use", "browser_use_external",
  "computer_use", "image_generation", "view_image", "in_app_browser", "goals", "hooks"];
const SPACES_TOOL_NAMES = ["get_context", "remember", "search", "read", "write"];

export function codexArgs(o: Pick<ConvOpts, "model" | "mcp" | "instructions">, prompt: string): string[] {
  const flags: string[] = [];
  for (const f of CODEX_OFF) flags.push("-c", `features.${f}=false`);
  flags.push("-c", 'web_search="disabled"');
  if (o.mcp) {
    flags.push("-c", `mcp_servers.spaces.url=${JSON.stringify(o.mcp.url)}`, "-c", 'mcp_servers.spaces.bearer_token_env_var="SPACES_EVAL_TOKEN"');
    // codex exec can't ask the user, so tool calls need pre-approval. The only space is an ephemeral synthetic one.
    for (const t of SPACES_TOOL_NAMES) flags.push("-c", `mcp_servers.spaces.tools.${t}.approval_mode="approve"`);
  }
  if (o.instructions) flags.push("-c", `developer_instructions=${JSON.stringify(o.instructions)}`);
  return ["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "--sandbox", "read-only", "--json",
    ...(o.model ? ["-m", o.model] : []), ...flags, prompt];
}

/** Parse `codex exec --json` output: shown text, token usage and failure. */
export function parseCodex(stdout: string): { answer: string; tokensIn: number; tokensOut: number; error?: string } {
  const events = stdout.split("\n").filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const texts = events.filter((e: any) => e.type === "item.completed" && e.item?.type === "agent_message").map((e: any) => String(e.item.text ?? ""));
  const usage = events.filter((e: any) => e.type === "turn.completed").at(-1)?.usage;
  const failed = events.find((e: any) => e.type === "turn.failed" || e.type === "error");
  // Anything but chat and MCP (shell, file edits, web search) could read the machine: the run is not isolated.
  const foreign = events.filter((e: any) => e.type === "item.completed" && ["command_execution", "file_change", "web_search"].includes(e.item?.type));
  const answer = texts.join("\n\n").trim();
  const error = failed ? `codex ${failed.type}: ${String(failed.error?.message ?? failed.message ?? "").slice(0, 200)}`
    : foreign.length ? `codex used non-Spaces tools (${[...new Set(foreign.map((e: any) => e.item.type))].join(", ")}): not isolated`
    : !usage ? "codex: missing usage" : !answer ? "codex: empty answer" : undefined;
  // Codex counts cached input inside input_tokens.
  return { answer, tokensIn: usage?.input_tokens ?? 0, tokensOut: usage?.output_tokens ?? 0, error };
}

/** Always --ephemeral and --ignore-user-config: nothing is saved to, or read from, the user's own Codex history. */
async function codexTurn(o: ConvOpts, message: string): Promise<AgentTurn> {
  const start = Date.now();
  const dir = mkdtempSync(join(tmpdir(), "spaces-handoff-codex-"));
  const once = () => new Promise<{ stdout: string; failed?: string }>((resolve) => {
    const child = execFile("codex", codexArgs(o, message), {
      cwd: dir, env: { ...process.env, SPACES_EVAL_TOKEN: o.mcp?.bearer ?? "" }, timeout: o.timeoutMs ?? 240_000, maxBuffer: 16_000_000,
    }, (err, stdout) => resolve({ stdout: String(stdout ?? ""), failed: err ? (err.killed ? "codex: timeout" : `codex: exit ${(err as any).code ?? "?"}`) : undefined }));
    child.stdin?.end();
  });
  try {
    let attempts = 0, parsed: ReturnType<typeof parseCodex> = { answer: "", tokensIn: 0, tokensOut: 0, error: "not run" };
    while (attempts < 2) { // one retry, like lib/claude.ts
      attempts++;
      const r = await once();
      raw(o.rawPath, { type: "eval_prompt", prompt: message });
      if (r.stdout.trim()) raw(o.rawPath, r.stdout.trim());
      parsed = parseCodex(r.stdout);
      if (r.failed && !parsed.error) parsed.error = r.failed;
      if (!parsed.error) break;
    }
    return { ok: !parsed.error, error: parsed.error, answer: parsed.answer, tokensIn: parsed.tokensIn, tokensOut: parsed.tokensOut,
      usd: 0, seconds: (Date.now() - start) / 1000, attempts };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---------- Scripted (no LLM; plumbing checks only) ----------

/** Minimal JSON-RPC tools/call against the MCP endpoint (the server is stateless, so no initialize is needed). */
export async function mcpCall(url: string, bearer: string, tool: string, args: Record<string, unknown>): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  const body = await res.text();
  const msg = (() => { try { return JSON.parse(body); } catch { return null; } })();
  if (!res.ok || !msg || msg.error) throw new Error(`mcp ${tool}: ${res.status} ${msg?.error?.message ?? ""}`.trim());
  return (msg.result?.content ?? []).map((b: any) => b.text ?? "").join("\n");
}

/**
 * Deterministic stand-in: the writer saves each user message as a note; reader B reads get_context and echoes it;
 * reader A says it doesn't know; reader C repeats its oracle instructions. Never reported as a result.
 */
async function scriptedTurn(o: ConvOpts, message: string): Promise<AgentTurn> {
  const start = Date.now();
  let answer: string;
  try {
    if (o.mcp && o.role === "writer") {
      await mcpCall(o.mcp.url, o.mcp.bearer, "remember", { note: message.slice(0, 500), topic: "handoff-scripted", stance: "confirmed" });
      answer = "Saved.";
    } else if (o.mcp) {
      answer = `From memory:\n${await mcpCall(o.mcp.url, o.mcp.bearer, "get_context", { task: message.slice(0, 900) })}`;
    } else {
      const known = o.instructions.split("\n").filter((l) => l.startsWith("- ")).join("\n");
      answer = known ? `From what I know:\n${known}` : "I don't have that information.";
    }
  } catch (e) {
    return { ok: false, error: `scripted: ${(e as Error).message}`, answer: "", tokensIn: 0, tokensOut: 0, usd: 0, seconds: (Date.now() - start) / 1000, attempts: 1 };
  }
  return { ok: true, answer, tokensIn: Math.ceil((message.length + answer.length) / 4), tokensOut: Math.ceil(answer.length / 4), usd: 0,
    seconds: (Date.now() - start) / 1000, attempts: 1 };
}
