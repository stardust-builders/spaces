// Interaction pass against the local harness (scripts/dev-web.mts --with-web). Mutates the demo data.
//   node scripts/ux-act.mjs [outDir]
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const B = process.env.BASE ?? "http://localhost:3100";
const out = process.argv[2] ?? "/tmp/ux-act";
mkdirSync(out, { recursive: true });
const cookie = (who) => readFileSync(join(ROOT, ".dev", `cookie-${who}.txt`), "utf8").trim();
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const VP = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
async function ctx(who, vp = "desktop") {
  const c = await browser.newContext({ ...VP[vp], acceptDownloads: true, baseURL: B });
  await c.addCookies([{ name: "spaces_session", value: cookie(who), domain: "localhost", path: "/", httpOnly: true, secure: true, sameSite: "Lax" }]);
  // Never leave localhost (WorkOS).
  await c.route((u) => !u.href.startsWith(B), (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>external</h1>" }));
  return c;
}
const results = [];
const errors = [];
async function step(name, fn) {
  try { const note = await fn(); results.push({ name, ok: true, note: note ?? "" }); console.log("PASS", name, note ?? ""); }
  catch (e) { results.push({ name, ok: false, note: String(e.message).split("\n")[0] }); console.log("FAIL", name, String(e.message).split("\n")[0]); }
}
const toast = async (p, re) => { const t = p.locator(".toast").filter({ hasText: re }); await t.first().waitFor({ timeout: 10000 }); return (await t.first().innerText()).trim(); };
const watch = (p) => { p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`)); p.on("console", (m) => { if (m.type() === "error" && !/webpack-hmr|404/.test(m.text())) errors.push(`${p.url()} ${m.text()}`); }); };

// ---- demo, desktop
const d = await ctx("demo");
const p = await d.newPage(); watch(p);

await step("Home: confirm an entry inline (no navigation)", async () => {
  await p.goto("/space");
  const badge = Number(await p.locator(".side .count").first().innerText());
  const card = p.locator(".review-card .item").first();
  const text = await card.locator(".item-text").innerText();
  await card.getByRole("button", { name: "Confirm", exact: true }).click();
  const t = await toast(p, /Confirmed/);
  if (p.url() !== `${B}/space`) throw new Error(`navigated to ${p.url()}`);
  await p.waitForFunction((n) => Number(document.querySelector(".side .count")?.textContent) === n - 1, badge, { timeout: 10000 });
  return `toast "${t}", badge ${badge}→${badge - 1}, "${text.slice(0, 40)}…"`;
});

await step("Review: confirm deep in the list keeps scroll position", async () => {
  await p.goto("/space/review");
  const item = p.locator(".rgroup .item").nth(8);
  await item.scrollIntoViewIfNeeded();
  await p.mouse.wheel(0, 200);
  await p.waitForTimeout(300);
  const before = await p.evaluate(() => scrollY);
  await item.getByRole("button", { name: "Confirm", exact: true }).click();
  await toast(p, /Confirmed/);
  await p.waitForTimeout(800);
  const after = await p.evaluate(() => scrollY);
  if (before < 500 || Math.abs(after - before) > 400) throw new Error(`scroll ${before} → ${after}`);
  return `scrollY ${before} → ${after}`;
});

await step("Review: Confirm all from one topic", async () => {
  await p.goto("/space/review");
  const g = p.locator(".rgroup").filter({ has: p.getByRole("button", { name: /Confirm all/ }) }).first();
  const label = await g.locator("h2").innerText();
  await g.getByRole("button", { name: /Confirm all/ }).click();
  const t = await toast(p, /Confirmed \d+ notes?/);
  return `${label}: "${t}"`;
});

await step("Rename agent", async () => {
  await p.goto("/space/agents");
  const card = p.locator(".agent-card").filter({ hasText: "Cursor (laptop)" });
  await card.getByLabel("Display name").fill("Cursor on laptop");
  await card.getByRole("button", { name: "Rename" }).click();
  await toast(p, /Renamed/);
  await p.goto("/space");
  if (!(await p.locator("main").innerText()).includes("Cursor on laptop")) throw new Error("new name not on Home");
  return "shows on Home";
});

await step("Create key, then revoke it via dialog", async () => {
  await p.goto("/space/settings/keys");
  await p.getByLabel("Label").fill("ux-test");
  await p.getByRole("button", { name: "Create key" }).click();
  const tok = await p.locator(".newkey code").innerText({ timeout: 10000 });
  if (!tok.startsWith("spc_")) throw new Error(`token ${tok.slice(0, 6)}`);
  await p.getByRole("button", { name: "I've copied it" }).click();
  const row = p.locator(".key").filter({ hasText: "ux-test" });
  await row.waitFor();
  await row.getByRole("button", { name: "Revoke" }).click();
  const dlg = p.locator("dialog[open]");
  await dlg.getByRole("button", { name: "Revoke key" }).click();
  await toast(p, /Key revoked/);
  await p.locator(".key.off").filter({ hasText: "ux-test" }).waitFor({ timeout: 10000 });
  return "spc_… shown once; row now revoked";
});

await step("Export zip download", async () => {
  await p.goto("/space/settings/export");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("link", { name: /Download .zip/ }).click()]);
  const f = join(out, dl.suggestedFilename());
  await dl.saveAs(f);
  const buf = readFileSync(f);
  if (buf.subarray(0, 2).toString() !== "PK") throw new Error("not a zip");
  return `${dl.suggestedFilename()} ${buf.length} bytes`;
});

await step("Dialog: Esc closes, focus returns", async () => {
  await p.goto("/space/topics/tax-2026");
  await p.getByRole("button", { name: "Topic actions" }).click();
  await p.getByRole("menuitem", { name: "Delete topic…" }).click();
  await p.locator("dialog[open]").waitFor();
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);
  if (await p.locator("dialog[open]").count()) throw new Error("still open");
  const f = await p.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  if (f !== "Topic actions") throw new Error(`focus on ${f}`);
  return `focus back on "${f}"`;
});

await step("Delete topic via … menu + dialog", async () => {
  await p.goto("/space/topics/marathon-training");
  await p.getByRole("button", { name: "Topic actions" }).click();
  await p.getByRole("menuitem", { name: "Delete topic…" }).click();
  await p.locator("dialog[open]").getByRole("button", { name: "Delete topic" }).click();
  await p.waitForURL(/\/space\/topics(\?|$)/, { timeout: 15000 });
  await toast(p, /Topic deleted/);
  if ((await p.locator("main").innerText()).includes("Marathon training")) throw new Error("still listed");
  if (p.url().includes("msg=")) await p.waitForURL((u) => !u.href.includes("msg="), { timeout: 5000 });
  return `at ${p.url().replace(B, "")}, msg param cleaned`;
});

await step("Doc edit saves a new version", async () => {
  await p.goto("/space/topics/kitchen-renovation");
  await p.getByRole("link", { name: "Edit", exact: true }).first().click();
  await p.getByLabel(/Content/).waitFor();
  const ta = p.getByLabel(/Content/);
  await ta.fill((await ta.inputValue()) + "\n- Permit: handled by CasaNova\n");
  await p.getByRole("button", { name: "Save changes" }).click();
  await toast(p, /Saved as a new version/);
  await p.waitForURL((u) => !u.search.includes("edit"));
  return "saved; back to rendered view";
});

// ---- demo, mobile
const m = await ctx("demo", "mobile");
const mp = await m.newPage(); watch(mp);
await step("Mobile: edit an entry inline", async () => {
  await mp.goto("/space/topics/kitchen-renovation");
  const item = mp.locator(".timeline .item").first();
  await item.getByRole("button", { name: "Edit", exact: true }).tap();
  const ta = item.getByLabel("Edit note");
  await ta.fill("Open shelving on the window wall, upper cabinets elsewhere.");
  await item.getByRole("button", { name: /Save/ }).tap();
  const t = await toast(mp, /Saved/);
  await mp.waitForTimeout(1500);
  const n = await mp.locator(".timeline .item-text").filter({ hasText: "Open shelving on the window wall, upper cabinets elsewhere." }).count();
  if (n !== 1) throw new Error(`edited text shown ${n} times`);
  const sw = await mp.evaluate(() => document.documentElement.scrollWidth);
  return `"${t}", scrollWidth ${sw}`;
});
await step("Mobile: More sheet navigates", async () => {
  await mp.goto("/space");
  await mp.getByRole("button", { name: "More" }).tap();
  const sheet = mp.locator("dialog[open]");
  await sheet.getByRole("link", { name: "Skills" }).tap();
  await mp.waitForURL(/\/space\/skills/);
  await mp.waitForTimeout(300);
  if (await mp.locator("dialog[open]").count()) throw new Error("sheet still open");
  await mp.screenshot({ path: join(out, "mobile-after-more.png") });
  return "→ /space/skills, sheet closed";
});
await step("Mobile: Review tab badge + confirm", async () => {
  await mp.goto("/space/review");
  await mp.locator(".rgroup .item").first().getByRole("button", { name: "Confirm", exact: true }).tap();
  await toast(mp, /Confirmed/);
  return "ok";
});

// ---- routing
await step("Routing: onboarded user on /start sees connect page", async () => {
  await p.goto("/start");
  const h = (await p.locator("h1").innerText()).replace(/\s+/g, " ");
  if (!/Connect another agent/.test(h)) throw new Error(h);
  if (await p.getByText("Step 1 of 2").count()) throw new Error("shows step 1");
  return h;
});
await step("Routing: signed-in Sign in → /space (onboarded)", async () => { await p.goto("/auth/login"); await p.waitForURL(/\/space$/); return p.url().replace(B, ""); });
await step("Routing: landing shows Open your space when signed in", async () => { await p.goto("/"); await p.getByRole("link", { name: /Open your space/ }).first().waitFor(); return "ok"; });

const n = await ctx("new");
const np = await n.newPage(); watch(np);
await step("Routing: new user Sign in → /start step 1", async () => {
  await np.goto("/auth/login"); await np.waitForURL(/\/start$/);
  await np.getByText("Step 1 of 2").waitFor();
  return (await np.locator("h1").innerText()).replace(/\s+/g, " ");
});
await step("New user completes step 1 → connect step, then Sign in → /space", async () => {
  await np.getByLabel("Your name").fill("Noa New");
  await np.getByLabel(/A few facts about you/).fill("Teacher in Haifa; I like concise answers.");
  await np.getByLabel(/What are you working on/).fill("Garden redesign");
  await np.keyboard.press("Enter");
  await np.getByRole("button", { name: "Continue" }).click();
  await np.getByText("Step 2 of 2").waitFor();
  await np.getByRole("tab", { name: "Claude Code" }).click();
  await np.getByText("claude mcp add --transport http spaces").waitFor();
  await np.goto("/auth/login"); await np.waitForURL(/\/space$/);
  const h = await np.locator("main h1").innerText();
  return `space header "${h}"`;
});
await step("Landing signed out shows Get started / Sign in", async () => {
  const a = await browser.newContext({ baseURL: B });
  const ap = await a.newPage();
  await ap.goto("/");
  await ap.getByRole("link", { name: /Get started/ }).waitFor();
  await ap.getByRole("link", { name: "Sign in" }).first().waitFor();
  await a.close();
  return "ok";
});
await step("Delete account (typed confirmation)", async () => {
  await np.goto("/space/settings/account");
  await np.getByRole("button", { name: "Delete account…" }).click();
  const dlg = np.locator("dialog[open]");
  const btn = dlg.getByRole("button", { name: "Delete everything" });
  if (await btn.isEnabled()) throw new Error("enabled before typing");
  await dlg.getByLabel(/Type/).fill("delete my account");
  await btn.click();
  await np.waitForURL(/\/\?deleted=1|\/$/, { timeout: 15000 });
  return np.url().replace(B, "");
});

await browser.close();
writeFileSync(join(out, "ux-act.json"), JSON.stringify({ results, errors }, null, 2));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed; page/console errors: ${errors.length}`);
for (const e of errors) console.log("  ", e.slice(0, 200));
