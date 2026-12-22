import { afterAll, beforeAll, expect, it } from "vitest";
import { scoped, type Db } from "../src/db.js";
import { remember } from "../src/context.js";
import { write } from "../src/core.js";
import { answerNamePrompt, namePromptState, reconcileSpaceName, safeStartPath, shouldAskName } from "../src/name-prompt.js";
import { dailySelection, isDefaultSpaceName, isEmailHandle, isLegacyProfileHandle, newestSetupNote, nextSetup, onboardingIdentity, parseOtherApps, parseSetup, parseSetupUpdate, setupCoverage, setupProgress, suggestedName, updateSetup } from "../src/onboarding.js";
import { DAILY_APPS, OFFICIAL_APPS, isOfficialApp } from "../src/connect-apps.js";
import { connectedApps } from "../src/connect-status.js";
import { captureEvents, type ProductEvent } from "../src/events.js";
import { freshDb, newPrincipal } from "./helpers.js";

import { BOOTSTRAP_BLOCK, GROK_PROMPT, SETUP_PROMPT } from "../web/lib/config.js";
import { IMPORT_PROMPT } from "../web/lib/import-prompt.js";

it("keeps the bootstrap block and tells users where to paste it in each app", () => {
  expect(SETUP_PROMPT).toContain(BOOTSTRAP_BLOCK);
  expect(SETUP_PROMPT).toContain("If you can't connect to remote MCP servers, say so in one sentence and stop. Don't offer workarounds.");
  expect(SETUP_PROMPT).toContain("Add the block below to your custom instructions (or memory)");
  expect(SETUP_PROMPT).toContain("ChatGPT. Open Settings → Personalization → Custom instructions. Add Spaces from the + menu in your chat.");
  expect(SETUP_PROMPT).toContain("Claude. Open Settings → Your Claude → Instructions");
  expect(SETUP_PROMPT).toContain("Grok. Grok Bot has no custom-instructions setting.");
});

it("the Grok message connects Spaces for Grok and its other agents, with a settings fallback", () => {
  expect(GROK_PROMPT).toContain("custom MCP connector");
  expect(GROK_PROMPT).toContain("for any other agents I use in Grok");
  expect(GROK_PROMPT).toContain("https://grok.com/connectors");
});

it("keeps the approval steps in the user-pasted web import prompts", () => {
  for (const prompt of [SETUP_PROMPT, IMPORT_PROMPT]) {
    expect(prompt).toContain("skip anything already saved in Spaces (check with get_context)");
    expect(prompt).toContain("Show me at most 20 items");
    expect(prompt).toContain("Save only the items I approve with remember");
  }
});

const time = "2026-11-22T09:00:00.000Z";
const later = "2026-11-22T09:01:00.000Z";
let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

it("validates setup updates and preserves the start time when resuming a step", () => {
  expect(parseSetupUpdate({ action: "visit", step: 4, app: "unknown" })).toBeNull();
  expect(parseSetupUpdate({ action: "visit", step: 6, app: "claude" })).toBeNull();
  expect(parseSetup({ step: 3, connected: ["claude", "bad", "claude"] })).toMatchObject({ step: 3, connected: ["claude"] });
  const connect = nextSetup({ connected: [] }, { action: "visit", step: 2, app: "claude" }, time);
  expect(nextSetup(connect, { action: "visit", step: 2, app: "claude" }, later).step_started_at).toBe(time);
  expect(nextSetup(connect, { action: "connected", app: "instinct" }, later)).toEqual(connect);
  const done = nextSetup(connect, { action: "connected", app: "claude" }, time);
  expect(done).toMatchObject({ step: 5, connected: ["claude"] });
  const trying = nextSetup(done, { action: "visit", step: 3, app: "claude" }, time);
  const preview = nextSetup(trying, { action: "visit", step: 4, app: "claude" }, later);
  expect(preview).toMatchObject({ note_started_at: time, step_started_at: later, step: 4 });
  expect(nextSetup(preview, { action: "skip" }, later).skipped_at).toBe(later);
  expect(nextSetup(preview, { action: "done" }, later).done_at).toBe(later);
});

it("tracks the intro and each app marked set up, skipped or reopened", () => {
  expect(parseSetupUpdate({ action: "app", app: "claude", state: "gone" })).toBeNull();
  expect(parseSetupUpdate({ action: "app", app: "nope", state: "done" })).toBeNull();
  expect(parseSetupUpdate({ action: "app", app: "claude-code", state: "done" })).toEqual({ action: "app", app: "claude", state: "done" });
  const seen = nextSetup({ connected: [] }, { action: "intro" }, time);
  expect(nextSetup(seen, { action: "intro" }, later).intro_seen_at).toBe(time);
  const skipped = nextSetup(seen, { action: "app", app: "grok", state: "skipped" }, time);
  const done = nextSetup(skipped, { action: "app", app: "claude", state: "done" }, time);
  expect(done).toMatchObject({ apps_done: ["claude"], apps_skipped: ["grok"] });
  // Setting up a skipped app moves it to done; reopening clears both.
  const grok = nextSetup(done, { action: "app", app: "grok", state: "done" }, time);
  expect(grok).toMatchObject({ apps_done: ["claude", "grok"], apps_skipped: [] });
  expect(nextSetup(grok, { action: "app", app: "claude", state: "open" }, time).apps_done).toEqual(["grok"]);
  expect(parseSetup({ connected: [], intro_seen_at: time, apps_done: ["claude", "bad"], apps_skipped: ["grok"] }))
    .toMatchObject({ intro_seen_at: time, apps_done: ["claude"], apps_skipped: ["grok"] });
});

it("persists each account's own skipped and completed setup progress", async () => {
  const p = await newPrincipal(db);
  const other = await newPrincipal(db);
  await updateSetup(db, p.accountId, { action: "visit", step: 2, app: "instinct" });
  await updateSetup(db, p.accountId, { action: "connected", app: "instinct" });
  const skipped = await updateSetup(db, p.accountId, { action: "skip" });
  expect(skipped).toMatchObject({ step: 5, connected: ["instinct"], skipped_at: expect.any(String) });
  const [account] = await db.query("select onboarding from accounts where id=$1", [p.accountId]);
  expect(account.onboarding).toEqual(JSON.parse(JSON.stringify(skipped)));
  expect(await db.query("select onboarding from accounts where id=$1", [other.accountId])).toEqual([{ onboarding: {} }]);
});

it("finds a newly saved note by the selected app without mixing in other accounts or apps", async () => {
  const p = await newPrincipal(db, "claude-web");
  const other = await newPrincipal(db, "claude-web");
  const since = new Date(Date.now() - 60000).toISOString();
  await scoped(db, p, async (tx) => {
    const saved = await remember(tx, p, { note: "Prefers short answers with the key point first.", kind: "preference" });
    await remember(tx, { ...p, agentClientId: "grok" }, { note: "Packing hiking boots." });
    expect(await newestSetupNote(tx, since, "claude")).toMatchObject({ id: saved.entry_id, slug: "@you", topic: "About you" });
    expect(await newestSetupNote(tx, since, "instinct")).toBeNull();
    expect(await newestSetupNote(tx, "2099-01-01", "claude")).toBeNull();
  });
  expect(await scoped(db, other, (tx) => newestSetupNote(tx, since, "claude"))).toBeNull();
});

/* ---------------------------------------------------------------- "Connect your agents" */

it("offers a single Claude daily choice, with Other as free text", () => {
  expect(DAILY_APPS).toEqual(["chatgpt", "claude", "grok", "gemini", "muse"]);
  expect(OFFICIAL_APPS).toEqual(["chatgpt", "claude"]); // official in the picker; the rest show Beta
  expect(DAILY_APPS.filter((app) => !isOfficialApp(app))).toEqual(["grok", "gemini", "muse"]);
});

it("parses Other text into distinct names", () => {
  expect(parseOtherApps(" Perplexity, copilot\nPERPLEXITY ;  Le  Chat ,, ")).toEqual(["Perplexity", "copilot", "Le Chat"]);
  expect(parseOtherApps("")).toEqual([]);
  expect(parseOtherApps(42)).toEqual([]);
  expect(parseOtherApps(Array.from({ length: 15 }, (_, i) => `App ${i}`).join(","))).toHaveLength(10);
});

it("builds the daily selection: registry order, typed supported apps folded in, the rest kept as unsupported", () => {
  const sel = dailySelection(["instinct", "instinct", "other", "nope"], "OpenAI, Perplexity, claude code", time);
  expect(sel).toEqual({ apps: ["chatgpt", "claude"], other: ["Perplexity"], other_text: "OpenAI, Perplexity, claude code", selected_at: time });
});

it("restores legacy Claude Code selections and connections as Claude", () => {
  const state = parseSetup({
    app: "claude-code", connected: ["claude-code", "claude"], skipped_apps: ["claude-code"],
    daily: { apps: ["claude-code", "claude", "grok"], selected_at: time },
  });
  expect(state).toMatchObject({
    app: "claude", connected: ["claude"], skipped_apps: ["claude"], daily: { apps: ["claude", "grok"] },
  });
  expect(dailySelection(["claude-code"], "", time).apps).toEqual(["claude"]);
});

it("offers Muse to users who previously saved it under Other", () => {
  const state = parseSetup({
    completed_at: time,
    daily: { apps: ["claude"], other: ["Muse", "Perplexity"], other_text: "Muse, Perplexity", selected_at: time },
  });
  expect(state.daily).toEqual({
    apps: ["claude", "muse"], other: ["Perplexity"], other_text: "Muse, Perplexity", selected_at: time,
  });
  expect(setupCoverage(state, ["claude"]).blindSpots).toEqual(["muse"]);
});

it("validates a selection: needs at least one app, chosen or typed", () => {
  expect(parseSetupUpdate({ action: "select", apps: [] })).toBeNull();
  expect(parseSetupUpdate({ action: "select", apps: ["instinct"] })).toBeNull();
  expect(parseSetupUpdate({ action: "select", apps: ["other"], other_text: " , " })).toBeNull();
  expect(parseSetupUpdate({ action: "select", apps: "claude" })).toBeNull();
  expect(parseSetupUpdate({ action: "select", apps: ["claude"], other_text: 5 })).toBeNull();
  expect(parseSetupUpdate({ action: "select", apps: [], other_text: "Perplexity" })).toEqual({ action: "select", apps: [], other_text: "Perplexity" });
  expect(parseSetupUpdate({ action: "select", apps: ["grok", "bad"] })).toEqual({ action: "select", apps: ["grok"], other_text: "" });
  // The checklist (step 5) can be visited without picking one app.
  expect(parseSetupUpdate({ action: "visit", step: 5 })).toEqual({ action: "visit", step: 5, app: undefined });
});

it("selecting lands on the checklist and survives a round trip through storage", () => {
  const skipped = { connected: [], skipped_at: time, skipped_apps: ["grok" as const] };
  const picked = nextSetup(skipped, { action: "select", apps: ["claude", "instinct"], other_text: "Perplexity" }, later);
  expect(picked).toMatchObject({ step: 5, app: undefined, skipped_at: undefined, skipped_apps: undefined, daily: { apps: ["claude"], other: ["Perplexity"] } });
  expect(parseSetup(JSON.parse(JSON.stringify(picked)))).toEqual(JSON.parse(JSON.stringify(picked)));
  expect(parseSetup({ daily: { apps: ["claude", "other", "bad"], other: ["X", 3], selected_at: time } }).daily).toEqual({ apps: ["claude"], other: ["X"], other_text: "", selected_at: time });
  expect(parseSetup({ daily: { apps: ["claude"] } }).daily).toBeUndefined();
});

const legacySelection = parseSetup({
  connected: [],
  daily: { apps: ["claude", "chatgpt", "grok", "instinct"], other: ["Perplexity"], selected_at: time },
});

it("counts progress over supported daily apps, from the wizard and from apps seen elsewhere", () => {
  expect(legacySelection.daily?.apps).toContain("instinct");
  const two = { ...legacySelection, connected: ["claude" as const, "instinct" as const] };
  expect(setupProgress(two, ["instinct"])).toEqual({ total: 3, connected: 1, remaining: ["chatgpt", "grok"], complete: false, label: "1 of 3 agents connected" });
  expect(setupProgress(two, ["chatgpt", "instinct", "grok"]).complete).toBe(true);
  expect(setupProgress(nextSetup({ connected: [] }, { action: "select", apps: ["grok"], other_text: "" }, time)).label).toBe("0 of 1 agent connected");
  // Only unsupported apps picked: nothing to connect, so the checklist is already complete.
  expect(setupProgress(nextSetup({ connected: [] }, { action: "select", apps: [], other_text: "Perplexity" }, time))).toMatchObject({ total: 0, complete: true });
});

it("finishes only when every daily app is connected, or by skipping them explicitly", () => {
  const one = { ...legacySelection, connected: ["claude" as const] };
  expect(nextSetup(one, { action: "done" }, later)).toEqual(one);
  expect(nextSetup(one, { action: "done" }, later, ["chatgpt", "instinct", "grok"]).done_at).toBe(later);
  // Picked apps but none connected: there's no leaving setup.
  const none = { ...legacySelection, connected: [] };
  expect(nextSetup(none, { action: "skip" }, later)).toEqual(none);
  expect(nextSetup(none, { action: "skip" }, later, ["instinct"]).skipped_at).toBe(later);
  const skipped = nextSetup(one, { action: "skip" }, later, ["instinct"]);
  expect(skipped).toMatchObject({ skipped_at: later, skipped_apps: ["chatgpt", "grok"] });
  // Without a daily selection (accounts from before this step) done and skip behave as before.
  expect(nextSetup({ connected: [] }, { action: "done" }, later).done_at).toBe(later);
  expect(nextSetup({ connected: [] }, { action: "skip" }, later)).toEqual({ connected: [], skipped_at: later, completed_at: later });
});

it("shows the coverage indicator after onboarding while a daily app is a blind spot", () => {
  expect(setupCoverage({ ...legacySelection, connected: ["claude", "chatgpt", "instinct"] }).visible).toBe(false); // still onboarding
  const skipped = nextSetup({ ...legacySelection, connected: ["claude", "chatgpt", "instinct"] }, { action: "skip" }, later);
  expect(setupCoverage(skipped)).toEqual({ visible: true, blindSpots: ["grok"], unsupported: ["Perplexity"], label: "2/3 agents connected · 1 blind spot" });
  expect(setupCoverage({ ...skipped, connected: ["claude"] }).label).toBe("1/3 agents connected · 2 blind spots");
  expect(setupCoverage(skipped, ["grok"]).visible).toBe(false); // connected later: the indicator goes away
  // Unsupported (Other) apps are never blind spots.
  const otherOnly = nextSetup(nextSetup({ connected: [] }, { action: "select", apps: [], other_text: "Perplexity" }, time), { action: "skip" }, later);
  expect(setupCoverage(otherOnly)).toMatchObject({ visible: false, blindSpots: [], unsupported: ["Perplexity"] });
  expect(setupCoverage({ connected: [], skipped_at: later }).visible).toBe(false);
});

it("keeps the indicator after onboarding even when a connect link reopens the wizard", () => {
  const skipped = nextSetup({ ...legacySelection, connected: ["claude"] }, { action: "skip" }, later);
  expect(skipped.completed_at).toBe(later);
  // Tapping "Connect Grok" in the indicator visits step 2, which clears skipped_at (resume setup)...
  const reopened = nextSetup(skipped, { action: "visit", step: 2, app: "grok" }, "2026-11-22T10:00:00.000Z");
  expect(reopened.skipped_at).toBeUndefined();
  // ...but onboarding stays completed, so the space keeps showing coverage rather than "Finish setting up".
  expect(reopened.completed_at).toBe(later);
  expect(setupCoverage(reopened)).toMatchObject({ visible: true, blindSpots: ["chatgpt", "grok"] });
  expect(nextSetup(reopened, { action: "skip" }, "2026-11-22T11:00:00.000Z").completed_at).toBe(later);
  expect(parseSetup(JSON.parse(JSON.stringify(reopened))).completed_at).toBe(later);
});

it("persists the selection, counts apps connected outside the wizard, and emits analytics", async () => {
  const events: ProductEvent[] = [];
  const restore = captureEvents(events);
  try {
    const p = await newPrincipal(db, "claude-code");
    await updateSetup(db, p.accountId, { action: "visit", step: 1 });
    await updateSetup(db, p.accountId, { action: "select", apps: ["claude", "instinct", "grok"], other_text: "Perplexity" });
    // An OAuth agent row for Instinct: connected without the wizard noticing.
    await db.query("insert into agents (account_id, agent_id, client_name) values ($1, 'oauth:abc', 'Instinct')", [p.accountId]);
    expect(await connectedApps(db, p.accountId)).toEqual(["instinct"]);
    await updateSetup(db, p.accountId, { action: "visit", step: 2, app: "claude" });
    await updateSetup(db, p.accountId, { action: "connected", app: "claude" });
    expect(await updateSetup(db, p.accountId, { action: "done" })).toMatchObject({ done_at: undefined });
    const skipped = await updateSetup(db, p.accountId, { action: "skip" });
    expect(skipped).toMatchObject({ daily: { apps: ["claude", "grok"], other: ["Perplexity"] }, connected: ["claude"], skipped_apps: ["grok"] });
    const [row] = await db.query("select onboarding from accounts where id=$1", [p.accountId]);
    expect(parseSetup(row.onboarding)).toEqual(skipped);
    expect(events.map((e) => [e.event, e.account_id === p.accountId])).toEqual([
      ["onboarding_step_viewed", true], ["onboarding_agents_selected", true], ["onboarding_step_viewed", true],
      ["onboarding_other_submitted", true], ["agent_connected", true], ["onboarding_skipped", true],
    ]);
    expect(events[1]).toMatchObject({ apps: ["claude", "grok"], other: ["Perplexity"], count: 3 });
    expect(events[3]).toMatchObject({ text: "Perplexity", unsupported: ["Perplexity"] });
    expect(events[4]).toMatchObject({ app: "claude", daily: true, progress: "1 of 2 agents connected" });
    expect(events[5]).toMatchObject({ remaining: 1, apps: ["grok"] });
  } finally { restore(); }
});


it("uses the authenticated name for signup defaults and omits Name when it is empty", () => {
  for (const name of [null, "", "   "]) {
    expect(onboardingIdentity(name)).toEqual({ name: "", nameLine: null, spaceName: "My space" });
  }
  expect(onboardingIdentity(" Ada ")).toEqual({ name: "Ada", nameLine: "- Name: Ada", spaceName: "Ada's space" });
});

it("suggests only the WorkOS first name and rejects the email handle", () => {
  const email = "jdoe98@example.com";
  expect(suggestedName({ name: "Ada Lovelace", email })).toBe("Ada");
  expect(suggestedName({ name: "Ada Lovelace", firstName: " Ada ", email })).toBe("Ada");
  expect(suggestedName({ name: "Lovelace", firstName: null, email })).toBe("");
  expect(suggestedName({ name: null, email })).toBe("");
  expect(suggestedName({ name: "JDOE98", email })).toBe("");
  expect(isEmailHandle(" JDOE98 ", email)).toBe(true);
  expect(isEmailHandle("Michael", email)).toBe(false);
  expect(onboardingIdentity("  Sam \t Rivera ", email).name).toBe("Sam Rivera");
  expect(onboardingIdentity("x".repeat(90), email).name).toHaveLength(80);
});

it("replaces the legacy About name via write and preserves other profile lines and a custom space name", async () => {
  const p = await newPrincipal(db, "legacy-handle");
  await db.query("update spaces set name='Custom space' where id=$1", [p.spaceId]);
  await scoped(db, p, async (tx) => {
    const [profile] = await tx.query("select id, revision from documents where shape='profile'");
    const result = await write(tx, p, {
      id: profile.id, expected_revision: profile.revision, stance: "confirmed",
      replace_section: { heading: "About", body: "- Name: Legacy-Handle\n- About: Hiking" },
    });
    expect(result).not.toHaveProperty("error");
  });
  const state = () => scoped(db, p, (tx) => namePromptState(tx, p));
  expect((await state()).eligible).toBe(true);
  await answerNamePrompt(db, p, "  Maya   Chen  ");
  expect(await state()).toMatchObject({
    eligible: false, account: { display_name: "Maya Chen" }, about: "- Name: Maya Chen\n- About: Hiking",
  });
  expect(await db.query("select name from spaces where id=$1", [p.spaceId])).toEqual([{ name: "Custom space" }]);
  expect(shouldAskName({ email: "legacy-handle@example.com", display_name: null, onboarding: {} }, "- Name: Maya")).toBe(true);
});

it("recognizes the old defaults and both mailbox title forms", () => {
  const email = "Mailbox98@example.com";
  for (const title of ["", "Personal", "My space", "Your space", "MAILBOX98", "Mailbox98's SPACE", "mailbox98’s space"]) {
    expect(isDefaultSpaceName(title, email)).toBe(true);
  }
  expect(isDefaultSpaceName("Family space", email)).toBe(false);
  expect(isDefaultSpaceName("someone else's space", email)).toBe(false);
  expect(isDefaultSpaceName("Mailbox98's space")).toBe(false);
});

it.each([
  ["named-user98’s space", "Michael's space"],
  ["Family space", "Family space"],
])("renders and reconciles a stored title of %s to %s", async (stored, expected) => {
  const p = await newPrincipal(db, stored === "Family space" ? "custom-space-owner" : "named-user98");
  await db.query("update spaces set name=$2 where id=$1", [p.spaceId, stored]);
  await db.query("update accounts set display_name='Michael' where id=$1", [p.accountId]);
  const title = await scoped(db, p, async (tx) => {
    const [account] = await tx.query<{ email: string; display_name: string }>(
      "select email, display_name from accounts where id=$1", [p.accountId]);
    return reconcileSpaceName(tx, p, account);
  });
  expect(title).toBe(expected);
  expect(await db.query("select name from spaces where id=$1", [p.spaceId])).toEqual([{ name: expected }]);
});

it("inserts an answered Name and renames a default space", async () => {
  const p = await newPrincipal(db, "typed-name");
  await db.query("update spaces set name=$2 where id=$1", [p.spaceId, "TYPED-NAME’s space"]);
  await answerNamePrompt(db, p, "Sam");
  expect(await scoped(db, p, (tx) => namePromptState(tx, p))).toMatchObject({
    eligible: false, about: expect.stringContaining("- Name: Sam"), account: { display_name: "Sam" },
  });
  expect(await db.query("select name from spaces where id=$1", [p.spaceId])).toEqual([{ name: "Sam's space" }]);
});

it("treats empty and handle answers as Skip and preserves the flag across wizard updates", async () => {
  for (const [client, answerFor] of [["skip-name", (email: string) => "  "], ["skip-handle", (email: string) => email]] as const) {
    const p = await newPrincipal(db, client);
    const [account] = await db.query<{ email: string }>("select email from accounts where id=$1", [p.accountId]);
    const state = () => scoped(db, p, (tx) => namePromptState(tx, p));
    const before = await state();
    expect(before.eligible).toBe(true);
    await answerNamePrompt(db, p, answerFor(account.email));
    const progress = await updateSetup(db, p.accountId, { action: "visit", step: 1 });
    expect(progress?.name_prompt?.skipped_at).toEqual(expect.any(String));
    expect(parseSetup({ name_prompt: { skipped_at: "invalid" } }).name_prompt).toBeUndefined();
    await answerNamePrompt(db, p, "Too late");
    expect(await state()).toMatchObject({ eligible: false, profile: before.profile, account: { display_name: null } });
  }
});

it("asks when display_name is missing or the profile Name is the email handle", () => {
  const account = (email: string, display_name: string | null, onboarding: unknown = {}) => ({ email, display_name, onboarding });
  expect(shouldAskName(account("ada.l@example.com", null), "")).toBe(true);
  expect(shouldAskName(account("ada.l@example.com", "Ada"), "- Name: Ada")).toBe(false);
  expect(shouldAskName(account("ada@example.com", "Ada Lovelace"), "- Name: ada")).toBe(true);
  expect(shouldAskName(account("ada@example.com", null, { name_prompt: { skipped_at: "2026-11-26T00:00:00Z" } }), "- Name: ada")).toBe(false);
});

it("returns to the /start page the person was opening, and nowhere else", () => {
  expect(safeStartPath("/start?step=2&app=claude")).toBe("/start?step=2&app=claude");
  expect(safeStartPath("/start")).toBe("/start");
  expect(safeStartPath("https://evil.example/start")).toBe("/start?step=1");
  expect(safeStartPath("/space")).toBe("/start?step=1");
});

it("lets someone called Ada use ada@…, but still flags a legacy mailbox Name line", () => {
  expect(onboardingIdentity("Ada", "ada@example.com").name).toBe("Ada");
  expect(isEmailHandle("Ada", "ada@example.com")).toBe(false);
  expect(isEmailHandle("ada@example.com", "ada@example.com")).toBe(true);
  expect(isEmailHandle("jdoe98", "jdoe98@example.com")).toBe(true);
  expect(isLegacyProfileHandle("Ada", "ada@example.com")).toBe(true);
});

it("keeps Grok Bot prompt links valid: no line breaks, under the length limit", async () => {
  const { grokBotPrompt } = await import("../web/lib/connect.js");
  const { FILL_FIRST, FILL_NEXT } = await import("../web/lib/import-prompt.js");
  const { SPACE_INSTRUCTION, CHAT_INSTRUCTION } = await import("../web/lib/config.js");
  for (const text of [GROK_PROMPT, FILL_FIRST, FILL_NEXT, SPACE_INSTRUCTION, CHAT_INSTRUCTION].filter(Boolean)) {
    const link = grokBotPrompt(text);
    expect(decodeURIComponent(link.split("text=")[1])).not.toMatch(/\n/);
    expect(link.split("text=")[1].length).toBeLessThanOrEqual(950);
  }
});
