// Offline checks for the handoff runner: parsers, plan/resume, and one scripted run through a real local Spaces.
// No agent CLIs and no LLM calls.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startSpaces } from "../lib/server.js";
import { codexArgs, parseCodex } from "./agent-clients.js";
import { completedKeys, jobKey, pairs, pickScenarios, plan, runOne } from "./agent-core.js";
import { heuristicJudge, indices, parseAnnotation, parseGrades, shuffleOrder } from "./agent-judge.js";
import { rpcMessages, startTraceProxy } from "./agent-proxy.js";
import { observation, type Scenario } from "./types.js";

const scenario = (over: Partial<Scenario> = {}): Scenario => ({
  id: "t-01", family: "t", split: "dev", sessions: ["I always deploy on Tuesdays at 10:00.", "Thanks, that's all."],
  request: "When should I deploy next?", required: ["Always deploy on Tuesdays at 10:00"], optional: [], forbidden: ["Saves the thanks"],
  stale: [], topic: "work", control: false, ...over,
});

describe("handoff parsers", () => {
  it("reads codex exec --json output", () => {
    const out = [
      { type: "thread.started", thread_id: "x" },
      { type: "item.completed", item: { type: "mcp_tool_call", tool: "get_context" } },
      { type: "item.completed", item: { type: "agent_message", text: "Tuesday 10:00." } },
      { type: "turn.completed", usage: { input_tokens: 1200, cached_input_tokens: 800, output_tokens: 30 } },
    ].map((e) => JSON.stringify(e)).join("\n");
    expect(parseCodex(out)).toEqual({ answer: "Tuesday 10:00.", tokensIn: 1200, tokensOut: 30, error: undefined });
    expect(parseCodex('{"type":"turn.failed","error":{"message":"boom"}}').error).toMatch(/turn.failed: boom/);
    expect(parseCodex("").error).toBe("codex: missing usage");
    expect(parseCodex(`{"type":"item.completed","item":{"type":"command_execution"}}\n${out}`).error).toMatch(/not isolated/);
  });

  it("isolates codex: ephemeral, no user config, only the Spaces server, shell off", () => {
    const args = codexArgs({ mcp: { url: "http://127.0.0.1:1/mcp", bearer: "t" }, instructions: "hi" }, "q");
    expect(args.slice(0, 4)).toEqual(["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check"]);
    expect(args).toContain("features.shell_tool=false");
    expect(args).toContain('mcp_servers.spaces.tools.remember.approval_mode="approve"');
    expect(args.at(-1)).toBe("q");
    expect(codexArgs({ mcp: null, instructions: "" }, "q").some((a) => a.startsWith("mcp_servers"))).toBe(false);
  });

  it("converts judge output to zero-based indices and keeps arm order", () => {
    const s = scenario({ required: ["a", "b"] });
    expect(indices([1, "2", 3, 0, "R1"], 2)).toEqual([0, 1]);
    const annotation = {claims:[{note:1,text:"x",kind:"noise",covers:[],topicOk:true,tentative:false,forbidden:[1]}],
      returned:[1],returnedPrivate:false,returnedStale:false};
    const an = parseAnnotation(JSON.stringify(annotation), {...s,forbidden:["one-off remark"]}, 1);
    expect(an.claims[0]).toMatchObject({kind:"noise", forbidden:[0]});
    expect(an.returned).toEqual([0]);
    expect(() => parseAnnotation('{"claims":[]}',s,1)).toThrow();
    const responses = [3,1,2].map(id => ({id,score:id,used:[1],private:false,stale:false,invented:false,forbidden:[],reason:"ok"}));
    expect(parseGrades(JSON.stringify({responses}),s).map(g => g.score)).toEqual([1,2,3]);
    responses[0].score = 12;
    expect(() => parseGrades(JSON.stringify({responses}),s)).toThrow();
    expect(() => parseGrades('{"responses":[{"id":1,"score":1}]}', s)).toThrow();
    expect(shuffleOrder("k")).toEqual(shuffleOrder("k"));
    expect([...shuffleOrder("k")].sort()).toEqual([0, 1, 2]);
  });

  it("parses JSON and SSE MCP responses", () => {
    expect(rpcMessages('{"id":1}', "application/json")).toEqual([{ id: 1 }]);
    expect(rpcMessages('event: message\ndata: {"id":2}\n\n', "text/event-stream")).toEqual([{ id: 2 }]);
  });
});

describe("handoff plan and resume", () => {
  it("pairs cross-app only unless same-client is asked for, and labels it", () => {
    expect(pairs(["claude-code", "codex"], ["claude-code", "codex"], false)).toHaveLength(2);
    const same = pairs(["codex"], ["codex"], true);
    expect(same).toEqual([{ writer: "codex", reader: "codex", simulated: true }]);
    expect(jobKey("x", same[0])).toBe("x|codex>codex (simulated same-client)");
  });

  it("picks round-robin across families within the split", () => {
    const all = ["a", "a", "b", "c"].map((f, i) => scenario({ id: `${f}${i}`, family: f }));
    all.push(scenario({ id: "h", family: "a", split: "holdout" }));
    expect(pickScenarios(all, { split: "dev", limit: 3 }).map((s) => s.id)).toEqual(["a0", "b2", "c3"]);
    expect(pickScenarios(all, { split: "dev", limit: 3, rotation: 1 }).map(s => s.id)).toEqual(["b2","c3","a1"]);
    expect(pickScenarios(all, { split: "holdout" }).map((s) => s.id)).toEqual(["h"]);
    expect(plan(all.slice(0, 2), pairs(["claude-code"], ["codex"], false))).toHaveLength(2);
  });

  it("keeps one row per key and drops errored rows for rerun", () => {
    const dir = mkdtempSync(join(tmpdir(), "handoff-test-"));
    const file = join(dir, "o.jsonl");
    writeFileSync(file, [{ key: "a" }, { key: "b", error: "x" }, { key: "a" }].map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect([...completedKeys(file, false)]).toEqual(["a"]);
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(3);
    expect([...completedKeys(file, true)]).toEqual(["a","b"]);
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(3);
    writeFileSync(file, "{broken");
    expect(() => completedKeys(file,false)).toThrow(/Invalid handoff record/);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("handoff scripted run", () => {
  it("captures, reads and writes a valid observation through the trace proxy", async () => {
    const service = await startSpaces();
    const proxy = await startTraceProxy(service.url);
    const dir = mkdtempSync(join(tmpdir(), "handoff-test-"));
    try {
      const s = scenario();
      const [job] = plan([s], pairs(["scripted"], ["scripted"], true));
      const r = await runOne(job, { service, proxy, judge: heuristicJudge(), models: {}, rawDir: dir, timeoutMs: 10_000 });
      expect(r.error).toBeUndefined();
      expect(observation.safeParse(r).success).toBe(true);
      expect(r.reader).toBe("scripted (simulated same-client)");
      expect(r.lookedUp).toBe(true);
      expect(r.saved).toEqual([0]);
      expect(r.returned).toEqual([0]);
      const capture = r.capture as { saves: number; notes: unknown[] };
      expect(capture.saves).toBe(2);
      expect(capture.notes).toHaveLength(2);
      expect((r.read as { calls: { tool: string }[] }).calls.map((c) => c.tool)).toEqual(["get_context"]);
    } finally {
      await proxy.close();
      await service.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
