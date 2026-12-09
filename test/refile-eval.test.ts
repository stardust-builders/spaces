import { afterEach, describe, expect, it } from "vitest";
import { jevRequest, readChoice, refileSuite, setup } from "../scripts/evals/suites/refile.js";

const ENV = { ...process.env };
afterEach(() => { process.env = { ...ENV }; });

describe("refile eval (Jev vs LLM filing)", () => {
  it("reads choice answers in either documented shape", () => {
    expect(readChoice({ answers: [{ type: "choice", name: "topic", choice: "car", probabilities: { car: 0.8, none: 0.2 } }] })).toEqual({ value: "car", confidence: 0.8 });
    expect(readChoice({ answers: { topic: { type: "choice", choice: "none", probabilities: { none: 0.6 } } } })).toEqual({ value: "none", confidence: 0.6 });
    expect(readChoice({ answers: [{ name: "topic", choice: "car", probabilities: [{ value: "car", probability: 0.72 }, { value: "none", probability: 0.26 }] }] })).toEqual({ value: "car", confidence: 0.72 });
    expect(readChoice({})).toEqual({ value: null });
  });

  it("asks one choice question per note with every topic plus none, zero data retention on", async () => {
    const s = (await setup(2))!;
    expect(s.ctx.notes.length).toBeGreaterThan(0);
    expect(s.label.size).toBe(s.ctx.notes.length);
    const req = jevRequest("typesafe-ai/jev-1.14.0", s.ctx, s.ctx.notes[0]);
    expect(req.input).toBe(s.ctx.notes[0].text);
    expect(req.questions[0].choices.map((c) => c.value)).toEqual([...s.ctx.topics.map((t) => t.slug), "none"]);
    expect(req.providerOptions.gateway.zeroDataRetention).toBe(true);
  }, 60_000);

  it("scores picks and applies confidence floors without extra calls", async () => {
    process.env.AI_GATEWAY_API_KEY = "test";
    const s = (await setup(2))!;
    const truth = new Map(s.ctx.notes.map((n) => [n.text.slice(0, 2000), s.label.get(n.id)!]));
    let calls = 0;
    // Stub gateway: right topic at 0.95 for even calls, "car"/wrong at 0.6 otherwise.
    const fetcher = (async (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      const right = truth.get(body.input)!;
      const ok = calls++ % 2 === 0;
      const choice = ok ? right : right === "car" ? "job-search" : "car";
      return new Response(JSON.stringify({ answers: [{ type: "choice", name: "topic", choice, probabilities: { [choice]: ok ? 0.95 : 0.6 } }], usage: { input_tokens: 1000 }, provider_metadata: { gateway: { cost: "0.000042" } } }));
    }) as unknown as typeof fetch;
    const r: any = await refileSuite({ models: ["typesafe-ai/jev-1.14.0"], limit: 2, fetcher });
    expect(calls).toBe(s.ctx.notes.length);
    const [f0, , f7] = r.tables[0].rows;
    expect(f0["confidence floor"]).toBe(0);
    expect(f0["filed right"] + f0.misfiled).toBe(1);
    expect(f7.misfiled).toBe(0);
    expect(f7["filed right"]).toBe(f0["filed right"]);
    expect(f0["cost $"]).toBeCloseTo(0.000042 * s.ctx.notes.length, 8);
  }, 60_000);
});
