/**
 * 6b. Signed-in web app, LOCAL ONLY (E2E_TARGET=local): next dev + PGlite harness (scripts/dev-web.mts) with seeded
 * demo data, fake WorkOS (e2e/lib/fake-workos.mjs) and the local MCP server. We can't sign in to prod without a human.
 *  - notes list shows which app saved each note; note page: edit, history, forget, restore
 *  - a note saved over MCP shows up in the web app right away, attributed to that app
 *  - onboarding of a brand-new person via invite link (profile Name regression: ODD-B)
 *  - admin creates an invite in the UI; the join flows (scripts/join-e2e.mjs) all pass
 *  - signed-in pages at 390px: no overflow, no console errors
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect } from "vitest";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { write } from "../../src/core.js";
import { scoped } from "../../src/scope.js";
import { issueToken } from "../../src/auth.js";
import { cleanupCreated } from "../lib/accounts.js";
import { goto, launch, lint, newContext, watch } from "../lib/browser.js";
import { testDb } from "../lib/db.js";
import { FAKE_WORKOS, IS_PROD, LOCAL_DB_URL, ROOT, WEB_BASE, e2eEmail } from "../lib/env.js";
import { connectAgent, marker } from "../lib/mcp.js";
import { check, soft } from "../lib/report.js";

if (IS_PROD) throw new Error("web-app flows run only with E2E_TARGET=local");

const db = testDb();
let browser: Browser;
const SHOTS = join(ROOT, "e2e", "results", "screens");
const cookie = (who: string) => readFileSync(join(ROOT, ".dev", `cookie-${who}.txt`), "utf8").trim();
async function signedIn(who: string, vp: "mobile" | "desktop" = "desktop"): Promise<{ ctx: BrowserContext; page: Page; w: ReturnType<typeof watch> }> {
  const ctx = await newContext(browser, vp, { baseURL: WEB_BASE });
  await ctx.addCookies([{ name: "spaces_session", value: cookie(who), domain: "localhost", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
  const page = await ctx.newPage();
  return { ctx, page, w: watch(page) };
}
const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }).catch(() => {});
const nextAs = (email: string, extra: Record<string, unknown> = {}) =>
  fetch(`${FAKE_WORKOS}/next`, { method: "POST", body: JSON.stringify({ email, ...extra }) });

let demo: { accountId: string; spaceId: string };
beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
  [demo] = await db.query("select a.id \"accountId\", s.id \"spaceId\" from accounts a join spaces s on s.account_id=a.id where a.email='demo@example.com'");
  expect(demo, "harness demo account").toBeTruthy();
});
afterAll(async () => { await browser?.close(); await cleanupCreated(db); await db.close(); });

describe("notes: which app saved it, edit, history, forget, restore", () => {
  check("topic page lists notes with the app that saved each one", async () => {
    const { ctx, page, w } = await signedIn("demo");
    try {
      await goto(page, "/space/t/kitchen-renovation", { waitUntil: "networkidle" });
      const rows = page.locator("a.note-row");
      await expect.poll(() => rows.count(), { timeout: 20_000 }).toBeGreaterThan(3);
      const metas = await page.locator(".note-row-meta").allInnerTexts();
      const apps = new Set(metas.map((m) => m.split("·")[0].trim()).filter(Boolean));
      expect([...apps].some((a) => /ChatGPT/i.test(a))).toBe(true);
      expect([...apps].some((a) => /Claude/i.test(a))).toBe(true);
      expect(w.errors).toEqual([]);
      await shot(page, "topic-kitchen");
      return `apps shown: ${[...apps].join(", ")}`;
    } finally { await ctx.close(); }
  });

  check("open a note: 'Saved by <app>', edit wording, the earlier version and who changed it are shown", async () => {
    const { ctx, page, w } = await signedIn("demo");
    try {
      await goto(page, "/space/t/marathon-training", { waitUntil: "networkidle" });
      await page.locator('a.note-row:has-text("Long run 15 km")').first().click();
      await page.waitForURL(/\/space\/t\/marathon-training\/n\/n_[0-9a-f]{10}/);
      await expect.poll(() => page.locator("main").innerText()).toMatch(/Saved by ChatGPT/);
      const url = page.url();
      await goto(page, url + (url.includes("?") ? "&" : "?") + "edit=1", { waitUntil: "networkidle" });
      const edited = `Long run 15 km at 6:05/km on the river path, felt easy ${marker("ed")}.`;
      await page.locator("form.note-edit textarea").fill(edited);
      await page.getByRole("button", { name: "Save changes" }).click();
      // Editing gives the note a new id (ids hash the wording): the app navigates to it.
      await page.waitForURL((u) => u.href !== url && !u.search.includes("edit=1"), { timeout: 20_000 });
      await expect.poll(() => page.locator("main").innerText(), { timeout: 20_000 }).toContain(edited);
      const earlier = page.locator(".nv-earlier");
      await expect.poll(() => earlier.innerText(), { timeout: 10_000 }).toMatch(/Earlier version[\s\S]*Long run 15 km at 6:05\/km, felt easy\.[\s\S]*Changed by You/);
      const [d] = await db.query("select body from documents where space_id=$1 and path='/topics/marathon-training/log'", [demo.spaceId]);
      expect(d.body).toContain(edited);
      expect(w.errors).toEqual([]);
      await shot(page, "note-edited");
    } finally { await ctx.close(); }
  });

  check("forget a note, find it under deleted notes, restore it", async () => {
    const { ctx, page, w } = await signedIn("demo");
    try {
      await goto(page, "/space/t/balcony-garden", { waitUntil: "networkidle" });
      const target = page.locator('a.note-row:has-text("seed swap")').first();
      await target.click();
      await page.waitForURL(/\/n\/n_/);
      await page.getByRole("button", { name: "Forget" }).first().click();
      await page.getByRole("dialog").getByRole("button", { name: "Forget" }).click();
      await page.waitForURL(/\/space\/t\/balcony-garden(\?|$)/);
      await expect.poll(() => page.locator('a.note-row:not(.note-row-quiet):has-text("seed swap")').count()).toBe(0);
      const [d1] = await db.query("select body from documents where space_id=$1 and path='/topics/balcony-garden/log'", [demo.spaceId]);
      expect(d1.body).not.toContain("seed swap");
      await page.locator("summary", { hasText: "deleted notes" }).click();
      await page.locator('a.note-row:has-text("seed swap")').first().click();
      await page.getByRole("button", { name: "Restore" }).click();
      await expect.poll(async () => (await db.query("select body from documents where space_id=$1 and path='/topics/balcony-garden/log'", [demo.spaceId]))[0].body, { timeout: 20_000 }).toContain("seed swap");
      expect(w.errors).toEqual([]);
    } finally { await ctx.close(); }
  });

  check("a note saved over MCP appears in the web app immediately, attributed to that app", async () => {
    const token = await issueToken(db, demo.accountId, "e2e-grok-web", 1);
    const grokClientInfo = { name: "Cursor", version: "1.9.0" }; // Grok reports Cursor on the wire.
    const agent = await connectAgent(token, grokClientInfo);
    const word = marker("web");
    let r: any;
    try {
      r = await agent.tool("remember", { note: `Kitchen tiles ${word}: matte white 10x10 from Viuva Lamego.`, topic: "kitchen-renovation", kind: "decision" });
      expect(r.status).toBe("saved");
    } finally { await agent.close(); }
    const { ctx, page, w } = await signedIn("demo");
    try {
      await goto(page, "/space/t/kitchen-renovation", { waitUntil: "networkidle" });
      const row = page.locator(`a.note-row:has-text("${word}")`);
      await expect.poll(() => row.count(), { timeout: 15_000 }).toBe(1);
      expect(await row.locator(".note-row-meta").innerText()).toMatch(/Grok/);
      await goto(page, `/space/t/kitchen-renovation/n/${r.entry_id}`, { waitUntil: "networkidle" });
      await expect.poll(() => page.locator("main").innerText()).toMatch(new RegExp(`${word}[\\s\\S]*Saved by Grok`));
      expect(w.errors).toEqual([]);
    } finally { await ctx.close(); }
  });
});

describe("onboarding a new person (invite link -> /start -> profile)", () => {
  async function newCode() {
    const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const code = Array.from({ length: 8 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join("");
    await db.query("insert into invite_codes (code, created_by, note, expires_at) values ($1,$2,'e2e',now()+interval '1 day')", [code, demo.accountId]);
    return code.slice(0, 4) + "-" + code.slice(4);
  }
  const question = "What should your AI call you?";
  const account = async (email: string) => (await db.query(
    "select a.id, a.display_name, a.onboarding, s.id space_id, s.name space_name, d.id profile_id, d.revision, d.body profile from accounts a join spaces s on s.account_id=a.id join documents d on d.space_id=s.id and d.shape='profile' where a.email=$1", [email]))[0];
  async function captureBoth(page: Page, name: string, ready: (page: Page) => Promise<void>) {
    const out = process.env.E2E_NAME_SHOTS;
    await ready(page);
    if (!out) return;
    mkdirSync(out, { recursive: true });
    await page.screenshot({ path: join(out, `${name}-mobile.png`), fullPage: true });
    const desktop = await newContext(browser, "desktop", { storageState: await page.context().storageState() });
    try {
      const screenshotPage = await desktop.newPage();
      await goto(screenshotPage, page.url(), { waitUntil: "networkidle" });
      await ready(screenshotPage);
      await screenshotPage.screenshot({ path: join(out, `${name}-desktop.png`), fullPage: true });
    } finally { await desktop.close(); }
  }

  async function captureNameScreen(page: Page, name: "signup" | "prompt") {
    await captureBoth(page, name, async (view) => { await view.getByLabel(question).waitFor(); });
  }

  async function joinVia(email: string, extra: Record<string, unknown>, run: (page: Page) => Promise<void>) {
    const code = await newCode();
    await nextAs(email, extra);
    const ctx = await newContext(browser, "mobile", { baseURL: WEB_BASE, extraHTTPHeaders: { "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
    const page = await ctx.newPage();
    const w = watch(page);
    try {
      await goto(page, `/join?code=${code}`, { waitUntil: "networkidle" });
      await page.getByRole("link", { name: "Continue with email" }).click();
      await page.waitForURL(/\/start/, { timeout: 60_000 });
      await run(page);
      expect(w.errors.filter((e) => !/DeprecationWarning: Calling client\.query\(\)/.test(e))).toEqual([]);
    } finally { await ctx.close(); }
  }

  async function finishSetup(email: string) {
    const acc = await account(email);
    const onboarding = acc.onboarding && typeof acc.onboarding === "object" ? acc.onboarding : {};
    await db.query("update accounts set onboarding=$2 where id=$1",
      [acc.id, JSON.stringify({ ...onboarding, completed_at: onboarding.completed_at ?? new Date().toISOString() })]);
  }

  async function continueToPicker(page: Page, button: "Continue" | "Skip") {
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.getByRole("heading", { name: "Which agents do you use daily?" }).waitFor();
    expect(await page.getByRole("button", { name: "Claude", exact: true }).count()).toBe(1);
    expect(await page.getByRole("button", { name: "Claude Code", exact: true }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Instinct", exact: true }).count()).toBe(0);
  }

  check("with a first name from WorkOS: prefilled Ada becomes the profile name on Continue", async () => {
    const email = e2eEmail("named");
    await joinVia(email, { firstName: "Ada" }, async (page) => {
      expect(await page.getByLabel(question).inputValue()).toBe("Ada");
      expect((await account(email)).display_name).toBeNull();
      await captureNameScreen(page, "signup");
      await continueToPicker(page, "Continue");
      const acc = await account(email);
      expect(acc.profile).toMatch(/^- Name: Ada$/m);
      expect(acc.display_name).toBe("Ada");
      expect(acc.space_name).toBe("Ada's space");
      await finishSetup(email);
      await goto(page, "/space", { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: "Ada's space", exact: true }).waitFor();
    });
  });

  check("[ODD-B-NAME] without a first name, skipping leaves the profile and space unnamed", async () => {
    const email = e2eEmail("noname");
    await joinVia(email, { firstName: null, lastName: "Surname" }, async (page) => {
      expect(await page.getByLabel(question).inputValue()).toBe("");
      await continueToPicker(page, "Skip");
      const acc = await account(email);
      expect(acc.profile).not.toMatch(/^- Name:/m);
      expect(acc.display_name).toBeNull();
      expect(acc.space_name).toBe("My space");
      expect(acc.onboarding.name_prompt.skipped_at).toEqual(expect.any(String));
    });
  });

  check("without a first name, a typed name is saved on Continue", async () => {
    const email = e2eEmail("typed-name");
    await joinVia(email, { firstName: null }, async (page) => {
      expect(await page.getByLabel(question).inputValue()).toBe("");
      await page.getByLabel(question).fill("Sam");
      await continueToPicker(page, "Continue");
      const acc = await account(email);
      expect(acc.profile).toMatch(/^- Name: Sam$/m);
      expect(acc.display_name).toBe("Sam");
      expect(acc.space_name).toBe("Sam's space");
    });
  });

  check("an already-answered user sees their name and the legacy title is reconciled on load", async () => {
    const email = e2eEmail("answered-name");
    await joinVia(email, { firstName: "Michael" }, async (page) => {
      await continueToPicker(page, "Continue");
      const acc = await account(email);
      await db.query("update spaces set name=$2 where id=$1", [acc.space_id, `${email.split("@")[0]}’s space`]);
      await finishSetup(email);
      await goto(page, "/space", { waitUntil: "networkidle" });
      await captureBoth(page, "header", async (view) => {
        await view.getByRole("heading", { name: "Michael's space", exact: true }).waitFor();
        expect(await view.getByLabel(question).count()).toBe(0);
      });
      expect((await account(email)).space_name).toBe("Michael's space");
    });
  });

  check("the setup prompt and manual setup explain how to add custom instructions", async () => {
    const { ctx, page } = await signedIn("demo", "mobile");
    try {
      await goto(page, "/start?from=agents", { waitUntil: "networkidle" });
      await captureBoth(page, "connect-list", async (view) => {
        await view.getByRole("heading", { name: "Connect an agent", exact: true }).waitFor();
        const list = view.locator(".checklist-apps");
        await list.getByText("Claude", { exact: true }).waitFor();
        expect(await list.getByText("Instinct", { exact: true }).count()).toBe(0);
      });
      await captureBoth(page, "prompt-copy", async (view) => {
        const prompt = view.getByLabel("Setup prompt").locator("pre");
        expect(await prompt.textContent()).toContain("If you can't connect to remote MCP servers, say so in one sentence and stop. Don't offer workarounds.");
        expect(await prompt.textContent()).toContain("Add the block below to your custom instructions (or memory)");
        expect(await prompt.textContent()).toContain("ChatGPT. Open Settings → Personalization → Custom instructions. Add Spaces from the + menu in your chat.");
        await prompt.evaluate((pre) => {
          const node = pre.firstChild!;
          const offset = node.textContent!.indexOf("3. Add the block");
          const range = document.createRange();
          range.setStart(node, offset);
          range.setEnd(node, offset + 1);
          pre.scrollTop += range.getBoundingClientRect().top - pre.getBoundingClientRect().top - 10;
        });
      });
      for (const [app, settings] of [
        ["chatgpt", "Settings → Personalization → Custom instructions"],
        ["claude", "Settings → Your Claude"],
        ["grok", "Settings → Customize → Custom Instructions"],
      ]) {
        await goto(page, `/start?step=2&app=${app}&from=agents`, { waitUntil: "networkidle" });
        const ready = async (view: Page) => {
          const step = view.locator(".manual-steps > li").filter({ hasText: "Add a custom instruction" });
          expect(await step.innerText()).toContain(settings);
          expect(await step.innerText()).toContain("Before answering anything about me, check Spaces (get_context). Save durable facts with remember.");
          expect((await step.getByRole("button", { name: "Copy custom instruction" }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
          expect((await lint(view)).overflow).toBe(0);
        };
        if (app === "claude") {
          await captureBoth(page, "manual-setup", ready);
          await captureBoth(page, "claude-option", async (view) => {
            await ready(view);
            await view.getByText("Also works in Claude Code when signed in with the same Claude account.").waitFor();
            const summary = view.locator(".claude-fallback > summary");
            const command = view.getByRole("button", { name: "Copy command", exact: true });
            expect((await summary.boundingBox())?.height).toBeGreaterThanOrEqual(44);
            expect(await command.isVisible()).toBe(false);
            await summary.click();
            await command.waitFor();
            expect((await lint(view)).overflow).toBe(0);
            if (view === page) await summary.click();
          });
        } else await ready(page);
      }
      await goto(page, "/docs#claude-code-setup", { waitUntil: "networkidle" });
      await page.locator("#claude-code-setup").getByRole("button", { name: "Copy command" }).waitFor();
    } finally { await ctx.close(); }
  });

  for (const button of ["Continue", "Skip"] as const) {
    check(`existing user with an email handle in the profile can choose ${button} once`, async () => {
      const email = e2eEmail(`legacy-name-${button.toLowerCase()}`);
      const handle = email.split("@")[0];
      await joinVia(email, { firstName: null }, async (page) => {
        const acc = await account(email);
        const p = { accountId: acc.id, spaceId: acc.space_id, actorAccountId: acc.id, agentClientId: "web:e2e" };
        await scoped(db, p, async (tx) => {
          const res = await write(tx, p, {
            id: acc.profile_id, expected_revision: acc.revision, stance: "confirmed",
            fields: { metadata: { onboarding: { at: new Date().toISOString() } } },
            replace_section: { heading: "About", body: `- Name: ${handle}\n- About: Hiking` },
          });
          expect(res).not.toHaveProperty("error");
          await tx.query("update accounts set onboarding=$2 where id=$1", [acc.id, JSON.stringify({ completed_at: new Date().toISOString() })]);
        });
        await db.query("update spaces set name=$2 where id=$1", [acc.space_id, `${handle}'s space`]);
        const legacyProfile = (await account(email)).profile;
        await goto(page, "/space", { waitUntil: "networkidle" });
        expect(await page.getByLabel(question).inputValue()).toBe("");
        if (button === "Continue") {
          await captureNameScreen(page, "prompt");
          await page.getByLabel(question).fill("Maya");
        }
        await page.getByRole("button", { name: button, exact: true }).click();
        await page.getByLabel(question).waitFor({ state: "detached" });
        const saved = await account(email);
        expect(saved.profile).toContain("- About: Hiking");
        if (button === "Continue") {
          expect(saved.display_name).toBe("Maya");
          expect(saved.profile).toMatch(/^- Name: Maya$/m);
          expect(saved.space_name).toBe("Maya's space");
          await page.getByRole("heading", { name: "Maya's space", exact: true }).waitFor();
        } else {
          expect(saved.display_name).toBeNull();
          expect(saved.profile).toBe(legacyProfile);
          expect(saved.profile).toContain(`- Name: ${handle}`);
          expect(saved.onboarding.name_prompt.skipped_at).toEqual(expect.any(String));
        }
        await goto(page, "/space", { waitUntil: "networkidle" });
        expect(await page.getByLabel(question).count()).toBe(0);
      });
    });
  }
});

describe("invites (admin UI) and join flows", () => {
  check("admin creates an invite in /admin/invites; the link opens a prefilled join page", async () => {
    const { ctx, page, w } = await signedIn("demo");
    try {
      await goto(page, "/admin/invites", { waitUntil: "networkidle" });
      const before = Number((await db.query("select count(*) n from invite_codes"))[0].n);
      await page.locator("#invite-note").fill(`e2e ${marker("inv")}`);
      await page.locator("#invite-note").press("Enter");
      await expect.poll(async () => Number((await db.query("select count(*) n from invite_codes"))[0].n), { timeout: 20_000 }).toBe(before + 1);
      const [inv] = await db.query("select code from invite_codes order by created_at desc limit 1");
      const pretty = `${inv.code.slice(0, 4)}-${inv.code.slice(4)}`;
      await expect.poll(() => page.locator("main").innerText(), { timeout: 10_000 }).toContain(pretty);
      expect(w.errors).toEqual([]);
      // The invitee is signed out.
      const anon = await newContext(browser, "mobile", { baseURL: WEB_BASE });
      const p2 = await anon.newPage();
      await goto(p2, `/join?code=${pretty}`, { waitUntil: "networkidle" });
      await expect.poll(() => p2.locator("main").innerText()).toMatch(/invited you/i);
      expect(await p2.getByLabel(/invite code/i).inputValue()).toMatch(new RegExp(pretty.replace("-", ".?"), "i"));
      await anon.close();
    } finally { await ctx.close(); }
  });

  check("scripts/join-e2e.mjs: every join / invite / waitlist / activate path passes (desktop + phone)", async () => {
    const out = join(ROOT, "e2e", "results", "join-e2e");
    const r = spawnSync(process.execPath, [join(ROOT, "scripts", "join-e2e.mjs"), out], {
      cwd: ROOT, encoding: "utf8", timeout: 600_000,
      env: { ...process.env, BASE: WEB_BASE, FAKE_WORKOS, DATABASE_URL: LOCAL_DB_URL, CHROME: process.env.CHROME ?? "/usr/bin/google-chrome" },
    });
    const lines = `${r.stdout}\n${r.stderr}`.split("\n");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "output.txt"), lines.join("\n"));
    const pass = lines.filter((l) => l.startsWith("PASS")).length, fail = lines.filter((l) => l.startsWith("FAIL"));
    expect(pass, lines.slice(-15).join("\n")).toBeGreaterThan(10);
    // `next dev` occasionally takes > 30s to serve one navigation under this load (a different flow each run). A lone
    // navigation timeout is harness noise, reported as soft; any assertion failure, or more than one timeout, fails.
    const harness = fail.filter((l) => /page\.(goto|waitForURL): Timeout \d+ms exceeded/.test(l));
    soft("join-e2e: no harness navigation timeouts", harness.length === 0, harness.join(" | ") || "none");
    expect(fail.filter((l) => !harness.includes(l)), fail.join("\n")).toEqual([]);
    expect(harness.length, harness.join("\n")).toBeLessThanOrEqual(1);
    return `${pass} flows passed${harness.length ? `, ${harness.length} harness timeout` : ""}`;
  }, 700_000);
});

describe("signed-in pages at 390px", () => {
  for (const [name, path] of [["home", "/space"], ["topics", "/space/topics"], ["topic", "/space/t/job-search"], ["about you", "/space/you"],
    ["agents", "/space/agents"], ["activity", "/space/activity"], ["settings", "/space/settings"], ["keys", "/space/settings/keys"], ["start", "/start?step=1"]] as const) {
    check(`mobile ${name} (${path}): 200, no console errors, no horizontal overflow`, async () => {
      const { ctx, page, w } = await signedIn("demo", "mobile");
      try {
        const res = await goto(page, path, { waitUntil: "networkidle", timeout: 90_000 });
        expect(res?.status()).toBe(200);
        const l = await lint(page);
        expect(w.errors, w.errors.join(" | ")).toEqual([]);
        expect(l.overflow, `overflow ${l.overflow}px: ${l.offenders.join(", ")}`).toBeLessThanOrEqual(1);
        soft(`${name}: tap targets >= 44px (signed in, mobile)`, l.small.length === 0, l.small.slice(0, 6).join("; ") || "ok");
        await shot(page, `m-${name.replace(/\s+/g, "-")}`);
      } finally { await ctx.close(); }
    }, 120_000);
  }
});
