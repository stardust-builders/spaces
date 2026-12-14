import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("../web/node_modules/server-only/index.js", () => ({}));
import { scoped, type Db } from "../src/db.js";
import type { Principal } from "../src/core.js";
import { ensureIndex } from "../src/retrieval.js";
import { freshDb, newPrincipal } from "./helpers.js";

// Activity notes are on in production (SPACES_ACTIVITY=1); the flag is read when context.ts loads.
process.env.SPACES_ACTIVITY = "1";
const { getContext, remember } = await import("../src/context.js");
const { runTool, touchAgent } = await import("../src/mcp.js");
const { crossAppLine, crossAppUse, topicsInProgress } = await import("../web/lib/home.js");
const { profileView } = await import("../web/lib/profile-view.js");

let db: Db;
beforeAll(async () => { db = await freshDb(); vi.stubEnv("LIBRARIAN", "off"); });
afterAll(async () => { vi.unstubAllEnvs(); await db.close(); });

const as = (p: Principal, agentClientId: string): Principal => ({ ...p, agentClientId });

it("counts notes one app saved that a different app read back, from logged ids only", async () => {
  const base = await newPrincipal(db, "cross-app");
  const claude = as(base, "oauth:claude-1"), chatgpt = as(base, "oauth:chatgpt-1"), claudeCode = as(base, "key:cc-1");
  await touchAgent(db, base.accountId, claude.agentClientId!, { name: "claude-ai" });
  await touchAgent(db, base.accountId, chatgpt.agentClientId!, { name: "openai-mcp" });
  await touchAgent(db, base.accountId, claudeCode.agentClientId!, { name: "claude-code" });

  await remember(db, claude, { note: "Dana trains for the Berlin marathon in September 2027.", topic: "marathon", kind: "fact", stance: "confirmed" });
  await remember(db, claude, { note: "Long runs are on Sunday mornings.", topic: "marathon", kind: "fact", stance: "confirmed" });
  expect(await scoped(db, base, (tx) => crossAppUse(tx))).toBeNull();

  // Claude Code reading Claude's notes is the same app: not a cross-app use.
  await runTool(db, { principal: claudeCode }, "get_context", { task: "marathon training plan" }, (tx) => getContext(tx, claudeCode, "marathon training plan"));
  expect(await scoped(db, base, (tx) => crossAppUse(tx))).toBeNull();

  const text = await runTool(db, { principal: chatgpt }, "get_context", { task: "marathon training plan" }, (tx) => getContext(tx, chatgpt, "marathon training plan"));
  const [logged] = await scoped(db, base, (tx) => tx.query<{ response: any }>(
    "select response from tool_calls where agent_client_id=$1 and tool='get_context' order by id desc limit 1", [chatgpt.agentClientId]));
  // Ids only: never the note text.
  expect(logged.response.ids.length).toBeGreaterThan(0);
  expect(logged.response.ids.every((id: string) => /^n_[0-9a-f]{10}$/.test(id) && text.includes(id))).toBe(true);
  expect(JSON.stringify(logged.response)).not.toMatch(/marathon|Sunday/i);

  const use = await scoped(db, base, (tx) => crossAppUse(tx));
  expect(use).toEqual({ saver: "Claude", readers: ["ChatGPT"], notes: 2 });
  expect(crossAppLine(use!)).toBe("ChatGPT used 2 of Claude's notes this week");
  expect(crossAppLine({ saver: "Claude", readers: ["ChatGPT", "Grok"], notes: 1 })).toBe("ChatGPT and Grok used one of Claude's notes this week");
});

it("flags topics with a current activity note as in progress", async () => {
  const p = as(await newPrincipal(db, "in-progress"), "oauth:claude-2");
  await remember(db, p, { note: "Kitchen plan: cabinets ordered, waiting on the countertop quote; next step is picking tiles.", topic: "kitchen", kind: "activity" });
  await remember(db, p, { note: "Budget is 40k.", topic: "garden", kind: "fact", stance: "confirmed" });
  const slugs = await scoped(db, p, async (tx) => { await ensureIndex(tx, p); return topicsInProgress(tx); });
  expect([...slugs]).toEqual(["kitchen"]);
});

it("You shows what apps learned and what you wrote yourself, attributed to the app, not the connection", async () => {
  const base = await newPrincipal(db, "you-page");
  const cursor = as(base, "oauth:cursor-1");
  await touchAgent(db, base.accountId, cursor.agentClientId!, { name: "cursor-vscode" });
  await scoped(db, base, (tx) => tx.query("update agents set display_name='Cursor (laptop)' where agent_id=$1", [cursor.agentClientId]));
  await remember(db, cursor, { note: "Uses tabs, not spaces.", topic: "profile", kind: "preference", stance: "confirmed" });
  await remember(db, cursor, { note: "Favorite coffee is a flat white.", topic: "profile", kind: "fact", stance: "confirmed" });
  await scoped(db, base, (tx) => tx.query(
    "update documents set body = replace(replace(body, '## Preferences\n', '## Preferences\n\n- Metric units\n'), '## Constraints\n', '## Constraints\n\n- No calls on Fridays\n') where shape='profile'"));
  const v = await scoped(db, base, (tx) => profileView(tx));
  expect(v.work.map((f) => [f.text, f.who])).toEqual([["Uses tabs, not spaces.", "Cursor"], ["Metric units", "You"]]);
  expect(v.know.map((f) => [f.text, f.who])).toEqual([["Favorite coffee is a flat white.", "Cursor"], ["No calls on Fridays", "You"]]);
});
