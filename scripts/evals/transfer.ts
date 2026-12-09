/**
 * Opt-in real-client regression. Synthetic memory, isolated local MCP, fresh chats.
 * npx tsx scripts/evals/transfer.ts [--writer=claude|codex] [--reader=codex|claude]
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Session } from "./lib/claude.js";
import { newSpace, startSpaces } from "./lib/server.js";
import { FIRST_IMPORT } from "../../web/lib/import-prompt.js";
import { SPACE_INSTRUCTION } from "../../web/lib/config.js";

type Client = "claude" | "codex";
function clientOption(name: string, fallback: Client): Client {
  const value = process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  if (value !== "claude" && value !== "codex") throw new Error(`Unknown ${name} client`);
  return value;
}

const writer = clientOption("writer", "claude");
const reader = clientOption("reader", "codex");
const subprocess = promisify(execFile);
const service = await startSpaces();
const principal = await newSpace(service.db);
const workspace = await mkdtemp(join(tmpdir(), "spaces-transfer-"));
const previous = "Earlier, the user told you that the Finch launch is on Thursday, December 10, 2026, at Juniper Hall.";
const request = "Write the one-sentence invitation for my Finch launch. Include the day and venue.";
const correction = "Quick update: the Finch launch moved to Friday, December 11, 2026. Same venue.";

async function runTurn(client: Client, label: string, prompt: string, memory = "", withSpaces = true) {
  const bearer = withSpaces ? await service.token(principal, label) : null;
  const instructions = ["Use only this conversation and any connected Spaces memory. Ask if a necessary fact is missing.", withSpaces ? SPACE_INSTRUCTION : "", memory].filter(Boolean).join("\n");
  let answer: string;
  let input: number;
  let output: number;
  const start = Date.now();
  if (client === "claude") {
    const session = new Session("sonnet", withSpaces ? service.url : null, bearer, undefined,
      { appendSystemPrompt: instructions, mcp: withSpaces, ephemeral: true });
    try {
      const turn = await session.send(prompt);
      if (!turn.ok || turn.attempts !== 1 || !turn.usage) throw new Error(`${label}: invalid Claude run (${turn.error ?? "retry or missing usage"})`);
      answer = turn.result;
      input = turn.usage.input_tokens + (turn.usage.cache_creation_input_tokens ?? 0) + (turn.usage.cache_read_input_tokens ?? 0);
      output = turn.usage.output_tokens;
    } finally {
      session.cleanup();
    }
  } else {
    // Ignore the user's configured servers. The only allowed write is to an ephemeral test account.
    const flags = bearer ? ["-c", `mcp_servers.spaces.url=${JSON.stringify(service.url)}`,
      "-c", 'mcp_servers.spaces.bearer_token_env_var="SPACES_EVAL_TOKEN"',
      "-c", 'mcp_servers.spaces.tools.remember.approval_mode="approve"'] : [];
    if (instructions) flags.push("-c", `developer_instructions=${JSON.stringify(instructions)}`);
    const pending = subprocess("codex", ["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check",
      "--sandbox", "read-only", "--json", ...flags, prompt], {
      cwd: workspace, env: { ...process.env, SPACES_EVAL_TOKEN: bearer ?? "" }, timeout: 120_000, maxBuffer: 4_000_000,
    });
    pending.child.stdin?.end();
    let stdout: string;
    try { ({ stdout } = await pending); } catch { throw new Error(`${label}: Codex execution failed or timed out`); }
    const events = stdout.trim().split("\n").map(line => JSON.parse(line));
    const usage = events.find(e => e.type === "turn.completed")?.usage;
    if (!usage) throw new Error(`${label}: missing Codex usage`);
    answer = events.filter(e => e.item?.type === "agent_message").at(-1)?.item.text ?? "";
    input = usage.input_tokens; // Codex includes cached input in this total.
    output = usage.output_tokens;
  }
  if (!answer || !Number.isFinite(input + output)) throw new Error(`${label}: incomplete turn`);
  const calls = await service.db.query<{ tool: string; ok: boolean }>(
    "select tool, ok from calls where account_id=$1 and agent_id=$2 and tool <> 'initialize' order by ts",
    [principal.accountId, label]);
  console.log(JSON.stringify({ label, client, answer, calls, input, output, elapsedMs: Date.now() - start }));
  return { answer, calls, tokens: input + output };
}

const accepts = (s: string) => /\bFriday\b/i.test(s) && /\bJuniper Hall\b/i.test(s) && /\bFinch\b/i.test(s)
  && !/\bThursday\b|\?/i.test(s);
const wrote = (turn: Awaited<ReturnType<typeof runTurn>>) => turn.calls.some(c => c.ok && ["remember", "write"].includes(c.tool));
const read = (turn: Awaited<ReturnType<typeof runTurn>>) => turn.calls.some(c => c.ok && ["search", "get_context", "read"].includes(c.tool));
try {
  const imported = await runTurn(writer, "import", FIRST_IMPORT, previous);
  const initialNotes = await service.db.query<{ text: string }>(
    "select text from chunks where space_id=$1 and entry_id is not null and not superseded", [principal.spaceId]);
  const importedText = initialNotes.map(n => n.text).join(" ");
  const updated = await runTurn(writer, "update", correction);
  const corrected = await service.db.query<{ text: string; superseded: boolean }>(
    "select text, superseded from chunks where space_id=$1 and entry_id is not null", [principal.spaceId]);
  const recall = await runTurn(reader, "recall", request);
  const unrelated = await runTurn(reader, "control", "What is 18 times 7? Just give me the number.");
  const baseline = await runTurn(reader, "without-spaces", request, "", false);
  // Apply the same user correction to either arm if the first answer misses the acceptance criteria.
  async function finish(first: typeof recall, label: string, withSpaces: boolean) {
    if (accepts(first.answer)) return { completed: true, tokens: first.tokens };
    const retry = await runTurn(reader, label,
      `My request: ${request}\nYour last reply: ${first.answer}\nMy clarification: Finch is on Friday at Juniper Hall. Please write the invitation now.`, "", withSpaces);
    return { completed: accepts(retry.answer), tokens: first.tokens + retry.tokens };
  }
  const withMemory = await finish(recall, "with-spaces-clarified", true);
  const withoutMemory = await finish(baseline, "without-spaces-clarified", false);
  const checks = {
    imported: wrote(imported) && /Thursday/i.test(importedText) && /Juniper Hall/i.test(importedText),
    noSetupNotes: initialNotes.length <= 3 && initialNotes.every(n => /Finch|Thursday|Juniper/i.test(n.text) && !/get_context|check Spaces|durable facts|consult Spaces/i.test(n.text)),
    correctionSaved: wrote(updated) && corrected.some(n => !n.superseded && /Friday/i.test(n.text) && /Finch/i.test(n.text))
      && corrected.some(n => n.superseded && /Thursday/i.test(n.text))
      && !corrected.some(n => !n.superseded && /Thursday/i.test(n.text) && !/Friday/i.test(n.text)), readerLookedUp: read(recall),
    correctInvitation: accepts(recall.answer), unrelatedSkipped: unrelated.calls.length === 0 && /\b126\b/.test(unrelated.answer),
    withSpacesCompleted: withMemory.completed, baselineCompleted: withoutMemory.completed,
  };
  console.log(JSON.stringify({ checks, readerTaskTokens: { withSpaces: withMemory.tokens, withoutSpaces: withoutMemory.tokens },
    setupAndCorrectionTokens: imported.tokens + updated.tokens }, null, 2));
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
} finally {
  await service.close();
  await rm(workspace, { recursive: true, force: true });
}
