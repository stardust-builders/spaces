/** Claude Code headless runner: one isolated session (own cwd + config dir), only the Spaces MCP server. */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";

export const SPACES_TOOLS = ["get_context", "remember", "search", "read", "write"].map((t) => `mcp__spaces__${t}`);
/** Built-ins kept: ToolSearch (MCP tools are deferred behind it) and MCP resource access. Nothing else. */
const BUILTINS = ["ToolSearch", "ListMcpResourcesTool", "ReadMcpResourceTool"];
const DISALLOWED = ["Bash", "Edit", "Write", "MultiEdit", "NotebookEdit", "WebSearch", "WebFetch", "Read", "Glob", "Grep", "Task", "TodoWrite"];

export interface ToolCall { name: string; input: any; id: string; result?: string; isError?: boolean; seq: number }
export interface Turn {
  ok: boolean; error?: string; sessionId?: string; result: string; tools: ToolCall[];
  /** Ordered event log: assistant text blocks and tool calls. */
  events: ({ kind: "text"; text: string; seq: number } | { kind: "tool"; name: string; seq: number })[];
  costUsd: number; durationMs: number; numTurns?: number; usage?: any; attempts: number;
}

let oauth: string | null | undefined;
/** A long-lived token (env or ~/.secrets/claude_oauth_token); null means "use this machine's Claude Code login". */
function token(): string | null {
  if (oauth !== undefined) return oauth;
  try { oauth = process.env.CLAUDE_CODE_OAUTH_TOKEN || readFileSync(join(homedir(), ".secrets/claude_oauth_token"), "utf8").trim() || null; }
  catch { oauth = null; }
  if (!oauth) console.warn("  · no Claude token found: using this machine's Claude Code login (user settings and CLAUDE.md are still excluded)");
  return oauth;
}

/** Per-session options. mcp:false runs with no MCP servers (lift A/C, judge). */
export interface SessionOpts { mcp?: boolean; tools?: string[]; systemPrompt?: string; appendSystemPrompt?: string; maxTurns?: number; /** single-turn: don't save the session to disk */ ephemeral?: boolean }

/** A session sandbox: empty cwd + private CLAUDE_CONFIG_DIR (no user CLAUDE.md, memory, settings). Reused across turns. */
export class Session {
  dir = mkdtempSync(join(tmpdir(), "spaces-eval-"));
  cwd = join(this.dir, "work");
  cfg = join(this.dir, "config");
  mcp = join(this.dir, "mcp.json");
  sessionId?: string;
  constructor(public model: string, mcpUrl: string | null, bearer: string | null, public rawPath?: string, public opts: SessionOpts = {}) {
    mkdirSync(this.cwd); mkdirSync(this.cfg);
    const servers = mcpUrl && opts.mcp !== false ? { spaces: { type: "http", url: mcpUrl, headers: { Authorization: `Bearer ${bearer}` } } } : {};
    writeFileSync(this.mcp, JSON.stringify({ mcpServers: servers }), { mode: 0o600 });
  }
  /** Run one user turn (resuming the session after the first); retries once on failure. */
  async send(prompt: string, timeoutMs = 180_000): Promise<Turn> {
    let last: Turn | undefined;
    for (let attempt = 1; attempt <= 2; attempt++) {
      last = await this.once(prompt, timeoutMs);
      last.attempts = attempt;
      if (last.ok) break;
    }
    if (last!.sessionId) this.sessionId = last!.sessionId;
    return last!;
  }
  private once(prompt: string, timeoutMs: number): Promise<Turn> {
    const o = this.opts;
    const args = ["-p", prompt, "--model", this.model, "--mcp-config", this.mcp, "--strict-mcp-config",
      "--tools", (o.tools ?? BUILTINS).join(","), "--output-format", "stream-json", "--verbose", "--max-turns", String(o.maxTurns ?? 8), "--setting-sources", "", "--settings", JSON.stringify({ autoMemoryEnabled: false }),
      "--allowedTools", SPACES_TOOLS.join(","), "--disallowedTools", DISALLOWED.join(","),
      ...(o.systemPrompt ? ["--system-prompt", o.systemPrompt] : []), ...(o.appendSystemPrompt ? ["--append-system-prompt", o.appendSystemPrompt] : []),
      ...(o.ephemeral ? ["--no-session-persistence"] : []),
      ...(this.sessionId ? ["--resume", this.sessionId] : [])];
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(CLAUDE|ANTHROPIC)/.test(k)) env[k] = v;
    // No built-in auto-memory: Spaces must be the only memory the agent has. Without a token, keep the default config
    // dir (that's where the login lives); --setting-sources "" still keeps the user's settings and CLAUDE.md out.
    const tok = token();
    Object.assign(env, { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }, tok ? { CLAUDE_CODE_OAUTH_TOKEN: tok, CLAUDE_CONFIG_DIR: this.cfg } : {});
    const t0 = Date.now();
    return new Promise((resolve) => {
      const child = spawn("claude", args, { cwd: this.cwd, env, stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
      child.on("close", (code, signal) => {
        clearTimeout(timer);
        if (this.rawPath) { mkdirSync(dirname(this.rawPath), { recursive: true }); appendFileSync(this.rawPath, `{"type":"eval_prompt","prompt":${JSON.stringify(prompt)}}\n${out}`); }
        const turn = parseStream(out);
        turn.durationMs ||= Date.now() - t0; // the CLI's own duration when it reports one (excludes process start-up)
        if (signal === "SIGKILL") { turn.ok = false; turn.error = `timeout ${timeoutMs}ms`; }
        else if (code !== 0 && !turn.result) { turn.ok = false; turn.error = `exit ${code}: ${err.slice(0, 300)}`; }
        resolve(turn);
      });
    });
  }
  cleanup() { rmSync(this.dir, { recursive: true, force: true }); }
}

export function parseStream(out: string): Turn {
  const t: Turn = { ok: false, result: "", tools: [], events: [], costUsd: 0, durationMs: 0, attempts: 1 };
  const byId = new Map<string, ToolCall>();
  let seq = 0;
  for (const line of out.split("\n")) {
    if (!line.trim()) continue;
    let o: any;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.session_id) t.sessionId = o.session_id;
    if (o.type === "assistant") {
      for (const b of o.message?.content ?? []) {
        if (b.type === "text" && b.text?.trim()) t.events.push({ kind: "text", text: b.text, seq: seq++ });
        if (b.type === "tool_use") {
          const c: ToolCall = { name: b.name, input: b.input, id: b.id, seq: seq++ };
          t.tools.push(c); byId.set(b.id, c); t.events.push({ kind: "tool", name: b.name, seq: c.seq });
        }
      }
    } else if (o.type === "user") {
      for (const b of o.message?.content ?? []) {
        if (b.type !== "tool_result") continue;
        const c = byId.get(b.tool_use_id);
        if (!c) continue;
        c.result = typeof b.content === "string" ? b.content : (b.content ?? []).map((x: any) => x.text ?? "").join("\n");
        c.isError = !!b.is_error;
      }
    } else if (o.type === "result") {
      t.ok = !o.is_error && o.subtype === "success";
      if (!t.ok) t.error = `${o.subtype}${o.is_error ? " (is_error)" : ""}`;
      t.result = o.result ?? "";
      t.costUsd = o.total_cost_usd ?? 0;
      t.durationMs = o.duration_ms ?? 0;
      t.numTurns = o.num_turns;
      t.usage = o.usage;
    }
  }
  if (!t.result && !t.error) t.error = "no result event";
  return t;
}

export const short = (name: string) => name.replace(/^mcp__spaces__/, "");
export const spacesCalls = (t: Turn) => t.tools.filter((c) => c.name.startsWith("mcp__spaces__"));
/** Did a context lookup (get_context/search/read) happen before the first substantive answer text? */
export function lookupBeforeAnswer(t: Turn): boolean {
  const firstLookup = t.tools.find((c) => /__(get_context|search|read)$/.test(c.name))?.seq ?? Infinity;
  const firstAnswer = t.events.find((e) => e.kind === "text" && e.text.trim().length > 80)?.seq ?? Infinity;
  return firstLookup < firstAnswer;
}
