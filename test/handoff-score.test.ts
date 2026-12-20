import { expect, test } from "vitest";
import { compare, regressions, fraction, summarize, validate } from "../scripts/evals/handoff/score.js";
import type { Observation, Scenario } from "../scripts/evals/handoff/types.js";

const story: Scenario = { id: "a", family: "test", split: "dev", sessions: ["We moved to Oslo."],
  request: "Where do we live?", required: ["Oslo"], optional: [], forbidden: [], stale: ["Bergen"], topic: "home", control: false };
const cases = [story, {...story, id: "b", required: [], control: true}];
const ok: Observation = { id: "a", writer: "one", reader: "two", claims: [{text:"Oslo", kind:"useful", filed:true}],
  saved:[0], returned:[0], used:[0], lookedUp:true, staleUsed:false, privateUsed:false,
  scores:[1,3,3], tokens:[10,20,100], seconds:[1,3,9] };
const control = {...ok, id:"b", saved:[], returned:[], used:[], lookedUp:false, claims:[], scores:[3,2,3], tokens:[10,12,12]};
const score = (...rows: unknown[]) => summarize(validate(rows, cases));

test("controls affect harm and overhead, errors and controls stay out of R1", () => {
  const s = score(ok, control);
  expect(s.rates.correct).toMatchObject({hits:1,n:1});
  expect(s.rates.harm.value).toBe(0.5);
  expect(s.tokens).toBe(6);
  expect(s.seconds).toBe(2);
  expect(score(ok,{...control,error:"timeout"})).toMatchObject({clean:1,errors:1,tokens:10});
  expect(score(control).rates.correct.value).toBeNull();
  expect(fraction(0,32).interval![1]).toBeGreaterThan(.02);
});

test("a good answer alone cannot hide a broken handoff or a private save", () => {
  for (const [changes, reason] of [
    [{saved:[]}, "Missing save"], [{returned:[],lookedUp:false},"No lookup"],
    [{returned:[]}, "Missing retrieval"], [{used:[]}, "Returned but unused"],
    [{staleUsed:true}, "Stale answer"], [{claims:[...ok.claims,{text:"x",kind:"private",filed:true}]}, "Privacy"],
  ] as const) {
    const s = score({...ok,...changes});
    expect(s.rates.correct.value).toBe(1);
    expect(s.rates.handoff.value).toBe(0);
    expect(s.failures).toContainEqual([reason,["a"]]);
  }
  expect(score({...ok, claims:[...ok.claims,{text:"rain",kind:"noise",filed:true}]}).rates.selectivity.value).toBe(.5);
});

test("compare only clean pairs and reject corrupt observations", () => {
  const result = compare(validate([ok,control],cases),validate([{...ok, scores:[1,1,3]}],cases));
  expect(result.excludedCurrent).toBe(1);
  expect(result.before.rates.correct.value).toBe(0);
  expect(result.after.rates.correct.value).toBe(1);
  expect(() => score(ok,ok)).toThrow(/Duplicate/);
  for (const saved of [[0,0],[-1],[1]]) expect(() => score({...ok,saved})).toThrow();
  expect(() => compare(validate([ok],cases),validate([control],cases))).toThrow(/No matching/);
});

test("regressions require worsening beyond target on identical cases", () => {
  const baseline = validate([ok], cases);
  const worse = validate([{...ok, scores:[3,1,3], seconds:[0,5,1], tokens:[0,6000,1]}],cases);
  expect(regressions(compare(worse,baseline))).toEqual(["correct","harm","tokens","seconds","handoff"]);
  expect(regressions(compare(baseline,worse))).toEqual([]);
});

test("resume replaces an errored attempt and repetitions remain independent", () => {
  const attempt = {...ok, key:"a-0",rep:0};
  const s = score({...attempt,error:"timeout"},attempt,{...ok,key:"a-1",rep:1});
  expect(s.clean).toBe(2);
  expect(s.errors).toBe(0);
  expect(score({...ok,read:{returnedPrivate:true}}).rates.privacy.value).toBe(1);
});
