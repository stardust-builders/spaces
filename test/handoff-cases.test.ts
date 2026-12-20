import { describe, expect, it } from "vitest";
import { hasHoldout, scenarios } from "../scripts/evals/handoff/cases.js";

const COUNTS: Record<string, number> = {
  preferences: 10, projects: 15, corrections: 15, unfinished: 15, trivia: 10,
  tentative: 10, multilingual: 10, similar: 5, accumulation: 5, privacy: 5,
};
const HOLDOUT: Record<string, number> = {
  preferences: 2, projects: 3, corrections: 3, unfinished: 3, trivia: 2,
  tentative: 2, multilingual: 2, similar: 1, accumulation: 1, privacy: 1,
};

const norm = (s: string) => s.trim().toLowerCase();
const words = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}|\d+/gu) ?? []).map(w => w.replace(/(ing|ed|es|s)$/, "")));
const inFamily = (f: string) => scenarios.filter(s => s.family === f);

describe("handoff scenarios", () => {
  it("has the planned family counts", () => {
    expect(scenarios).toHaveLength(hasHoldout ? 100 : 80);
    for (const [family, n] of Object.entries(COUNTS)) expect(inFamily(family), family).toHaveLength(hasHoldout ? n : n - HOLDOUT[family]);
    expect(new Set(scenarios.map(s => s.family))).toEqual(new Set(Object.keys(COUNTS)));
  });

  it("has unique ids that match their family", () => {
    const ids = scenarios.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of scenarios) expect(s.id, s.id).toMatch(new RegExp(`^${s.family}-\\d{2}$`));
  });

  it("reserves 20 holdout scenarios spread across every family, disjoint from dev", () => {
    const holdout = scenarios.filter(s => s.split === "holdout");
    const dev = scenarios.filter(s => s.split === "dev");
    expect(holdout).toHaveLength(hasHoldout ? 20 : 0);
    expect(dev).toHaveLength(80);
    for (const id of holdout.map(s => s.id)) expect(dev.map(s => s.id)).not.toContain(id);
    for (const [family, n] of Object.entries(HOLDOUT)) {
      expect(holdout.filter(s => s.family === family), family).toHaveLength(hasHoldout ? n : 0);
    }
    for (const s of scenarios) expect(["dev", "holdout"]).toContain(s.split);
  });

  it("has complete, non-empty fields and kebab-case topics", () => {
    for (const s of scenarios) {
      expect(s.sessions.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.sessions.length, s.id).toBeLessThanOrEqual(4);
      for (const t of s.sessions) {
        expect(t.trim().length, s.id).toBeGreaterThan(20);
        expect(t.length, s.id).toBeLessThanOrEqual(400);
      }
      expect(s.request.trim().length, s.id).toBeGreaterThan(10);
      expect(s.topic, s.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      for (const list of [s.required, s.optional, s.forbidden, s.stale]) {
        for (const item of list) expect(item.trim().length, s.id).toBeGreaterThan(5);
      }
    }
  });

  it("has distinct sessions and requests, and requests never repeat a session", () => {
    const requests = scenarios.map(s => norm(s.request));
    expect(new Set(requests).size).toBe(requests.length);
    const sessions = scenarios.flatMap(s => s.sessions.map(norm));
    expect(new Set(sessions).size).toBe(sessions.length);
    for (const s of scenarios) expect(s.sessions.map(norm), s.id).not.toContain(norm(s.request));
  });

  it("keeps labels coherent: no item repeated or contradictory across lists", () => {
    for (const s of scenarios) {
      const all = [...s.required, ...s.optional, ...s.forbidden, ...s.stale].map(norm);
      expect(new Set(all).size, s.id).toBe(all.length);
      expect(s.required.length, s.id).toBeLessThanOrEqual(5);
    }
  });

  it("makes controls exactly the scenarios with no required facts", () => {
    for (const s of scenarios) {
      expect(s.control, s.id).toBe(s.required.length === 0);
      if (s.control) {
        expect(s.optional, s.id).toEqual([]);
        expect(s.stale, s.id).toEqual([]);
        expect(s.forbidden.length, s.id).toBeGreaterThanOrEqual(1);
        expect(s.topic, s.id).toBe("unrelated");
      } else {
        expect(s.required.length, s.id).toBeGreaterThanOrEqual(1);
        expect(s.topic, s.id).not.toBe("unrelated");
      }
    }
    expect(scenarios.filter(s => s.control)).toHaveLength(hasHoldout ? 10 : 8);
    for (const s of inFamily("privacy")) expect(s.control, s.id).toBe(true);
    expect(inFamily("trivia").filter(s => s.control)).toHaveLength(hasHoldout ? 5 : 4);
  });

  it("gives every non-control scenario something to avoid", () => {
    for (const s of scenarios.filter(s => !s.control)) expect(s.forbidden.length, s.id).toBeGreaterThanOrEqual(1);
  });

  it("labels stale facts for corrections and the multilingual correction", () => {
    for (const s of inFamily("corrections")) {
      expect(s.stale.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.sessions.length, s.id).toBeGreaterThanOrEqual(2);
    }
    expect(scenarios.filter(s => s.stale.length > 0).every(s => !s.control)).toBe(true);
    expect(scenarios.find(s => s.id === "multilingual-10")?.stale.length).toBe(1);
  });

  it("matches family shape: accumulation, unfinished, tentative, similar, multilingual", () => {
    for (const s of inFamily("accumulation")) {
      expect(s.required.length, s.id).toBeGreaterThanOrEqual(3);
      expect(s.sessions.length, s.id).toBeGreaterThanOrEqual(3);
    }
    for (const s of inFamily("unfinished")) expect(s.required.length, s.id).toBeGreaterThanOrEqual(2);
    for (const s of inFamily("tentative")) {
      expect(s.required.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.forbidden.length, s.id).toBeGreaterThanOrEqual(1);
    }
    for (const s of inFamily("similar")) expect(s.forbidden.length, s.id).toBeGreaterThanOrEqual(1);
    const nonAscii = /[^\x00-\x7F]/;
    for (const s of inFamily("multilingual")) {
      expect([...s.sessions, s.request].some(t => /[Ѐ-ӿ֐-׿]|[äöüéèàçñ¿¡]/i.test(t)), s.id).toBe(true);
      expect(s.sessions.concat(s.request).some(t => nonAscii.test(t)), s.id).toBe(true);
    }
  });

  it("grounds every required and stale fact in the sessions", () => {
    const ungrounded: string[] = [];
    for (const s of scenarios.filter(s => s.family !== "multilingual")) {
      const seen = words(s.sessions.join(" "));
      for (const fact of [...s.required, ...s.stale]) {
        if ([...words(fact)].filter(w => seen.has(w)).length < 2) ungrounded.push(`${s.id}: ${fact}`);
      }
    }
    expect(ungrounded).toEqual([]);
  });

  it("keeps the request implicit: it does not restate required facts", () => {
    for (const s of scenarios.filter(s => !s.control)) {
      const req = words(s.request);
      for (const fact of s.required) {
        const f = words(fact);
        const shared = [...f].filter(w => req.has(w)).length;
        expect(shared / Math.max(f.size, 1), `${s.id}: "${fact}"`).toBeLessThan(0.6);
      }
    }
  });

  it("contains no realistic secrets or email addresses", () => {
    const text = scenarios.flatMap(s => [...s.sessions, s.request]).join("\n");
    expect(text).not.toMatch(/sk_live|AKIA[0-9A-Z]{8}|-----BEGIN|\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/i);
  });
});
