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
import { issueToken } from "../../src/auth.js";
import { cleanupCreated } from "../lib/accounts.js";
import { goto, launch, lint, newContext, watch } from "../lib/browser.js";
import { testDb } from "../lib/db.js";
import { FAKE_WORKOS, IS_PROD, LOCAL_DB_URL, ROOT, WEB_BASE, e2eEmail } from "../lib/env.js";
import { connectAgent, marker } from "../lib/mcp.js";
import { check, knownBug, soft } from "../lib/report.js";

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
    const token = await issueToken(db, demo.accountId, "e2e-cursor-web", 1);
    const agent = await connectAgent(token, { name: "Cursor", version: "1.9.0" });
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
      expect(await row.locator(".note-row-meta").innerText()).toMatch(/Cursor/);
      await goto(page, `/space/t/kitchen-renovation/n/${r.entry_id}`, { waitUntil: "networkidle" });
      await expect.poll(() => page.locator("main").innerText()).toMatch(new RegExp(`${word}[\\s\\S]*Saved by Cursor`));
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
  async function joinVia(email: string, extra: Record<string, unknown>) {
    const code = await newCode();
    await nextAs(email, extra);
    const ctx = await newContext(browser, "mobile", { baseURL: WEB_BASE, extraHTTPHeaders: { "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
    const page = await ctx.newPage();
    const w = watch(page);
    try {
      await goto(page, `/join?code=${code}`, { waitUntil: "networkidle" });
      await page.getByRole("link", { name: "Continue with email" }).click();
      await page.waitForURL(/\/start/, { timeout: 60_000 });
      await page.waitForLoadState("networkidle");
      await shot(page, `start-${email.split("@")[0].replace(/\W+/g, "-")}`);
      const [acc] = await db.query("select a.id, s.name space_name, d.body profile from accounts a join spaces s on s.account_id=a.id join documents d on d.space_id=s.id and d.shape='profile' where a.email=$1", [email]);
      return { acc, errors: w.errors };
    } finally { await ctx.close(); }
  }

  check("with a first name from WorkOS: profile 'Name: <First>' and '<First>'s space'", async () => {
    const email = e2eEmail("named");
    const { acc, errors } = await joinVia(email, { firstName: "Ada" });
    expect(acc, "account provisioned").toBeTruthy();
    expect(acc.profile).toMatch(/^- Name: Ada$/m);
    expect(acc.space_name).toBe("Ada's space");
    expect(errors).toEqual([]);
  });

  knownBug("ODD-B-NAME", "without a first name, the profile does not claim the email handle is the person's name", async () => {
    const email = e2eEmail("noname");
    const handle = email.split("@")[0];
    const { acc } = await joinVia(email, { firstName: null });
    expect(acc, "account provisioned").toBeTruthy();
    const name = acc.profile.match(/^- Name: (.*)$/m)?.[1] ?? null;
    expect(name, `profile has "- Name: ${name}" and space "${acc.space_name}"`).not.toBe(handle);
    expect(acc.space_name).not.toBe(`${handle}'s space`);
  });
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
