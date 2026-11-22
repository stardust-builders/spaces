// Screenshot + UX lint every web page against the local harness (scripts/dev-web.mts --with-web).
//   node scripts/shots.mjs <outDir> [--only=name,name]
// Env: BASE (default http://localhost:3100), CHROME (default /usr/bin/google-chrome).
// Output: <outDir>/<page>-<mobile|desktop>.png (full page) + report.json (status, console/page errors,
// horizontal overflow + offending elements, <44px touch targets on mobile, unlabeled images/inputs/buttons, load time).
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE ?? "http://localhost:3100";
const out = process.argv[2];
if (!out) { console.error("usage: node scripts/shots.mjs <outDir> [--only=a,b]"); process.exit(1); }
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
mkdirSync(out, { recursive: true });
const cookieOf = (who) => readFileSync(join(ROOT, ".dev", `cookie-${who}.txt`), "utf8").trim();

const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

// who selects a session or pending activation fixture. Page targets may discover a link or submit an invite.
const PAGES = [
  ["landing", null, "/"],
  ["landing-signed-in", "demo", "/"],
  ["landing-with-spaces", null, { path: "/#how-demo", select: "demo-with" }],
  ["docs", null, "/docs"],
  ["join", null, "/join"],
  ["join-prefilled", null, "/join?code=K7QM-4TXD"],
  ["join-invalid", null, "/join?code=K7QM-4TXB"],
  ["join-used", null, "/join?code=P2KW-9HCN"],
  ["join-expired", null, "/join?code=B4RT-7YEV"],
  ["activate-signedout", null, "/activate"],
  ["activate", "pending", "/activate"],
  ["activate-invalid", "pending-scenario", { path: "/activate", submit: "K7QM-4TXB", expect: "We couldn't find that code." }],
  ["activate-used", "pending-scenario", { path: "/activate", submit: "P2KW-9HCN", expect: "This code has already been used." }],
  ["activate-expired", "pending-scenario", { path: "/activate", submit: "B4RT-7YEV", expect: "This code expired" }],
  ["activate-valid", "pending-scenario", { path: "/activate", submit: { mobile: "H8VD-2KQA", desktop: "Q7YW-4DPN" }, expect: "You're in!" }],
  ["start-signedout", null, "/start"],
  ["start-demo", "demo", "/start?step=1"],
  ["start-new", "new", "/start?step=1"],
  ["start-claude", "new", "/start?app=claude"],
  ["start-cursor", "new", "/start?app=cursor"],
  ["start-first-note", "setup-waiting", { path: "/start", expect: "Ask Claude to save a note" }],
  ["start-see-note", "setup", { path: "/start?step=4&app=claude", expect: "Claude saved your first note" }],
  ["start-done", "setup", { path: "/start?step=5&app=claude", expect: "You're set!" }],
  ["space", "demo", "/space"],
  ["review", "demo", "/space/review"],
  ["profile", "demo", "/space/profile"],
  ["topics", "demo", "/space/topics"],
  ["topics-archived", "demo", "/space/topics?all=1"],
  ["topic", "demo", "/space/topics/kitchen-renovation"],
  ["topic-inbox", "demo", "/space/topics/inbox"],
  ["about-you", "demo", "/space/you"],
  ["notes-topic", "demo", "/space/t/kitchen-renovation"],
  ["notes-suggested", "demo", "/space/t/kitchen-renovation?filter=suggested"],
  ["notes-starter", "new", "/space/t/getting-started"],
  ["notes-detail", "demo", { from: "/space/t/kitchen-renovation", css: 'a.note-row:has-text("Chose oak countertops")' }],
  ["notes-details-panel", "demo", { from: "/space/t/kitchen-renovation", css: 'a.note-row:has-text("Chose oak countertops")', suffix: "?details=1" }],
  ["notes-history", "demo", { from: "/space/t/kitchen-renovation", css: 'a.note-row:has-text("Chose oak countertops")', suffix: "?details=1", mobileClick: "History" }],
  ["notes-search", "demo", { path: "/space/t/kitchen-renovation", searchQuery: "countertops" }],
  ["doc-artifact", "demo", { from: "/space/t/kitchen-renovation", css: 'a.note-row:has-text("Contractor quote comparison")' }],
  ["doc-overview-edit", "demo", { from: "/space/t/kitchen-renovation", css: 'a.note-row:has-text("About this topic")', suffix: "?edit=1" }],
  ["skills", "demo", "/space/skills"],
  ["skill", "demo", { from: "/space/skills", css: 'a[href^="/space/doc/"]:has-text("Weekly review")' }],
  ["agents", "demo", "/space/agents"],
  ["keys", "demo", "/space/settings/keys"],
  ["activity", "demo", "/space/activity"],
  ["activity-filtered", "demo", "/space/activity?topic=kitchen-renovation"],
  ["settings-export", "demo", "/space/settings/export"],
  ["settings-account", "demo", "/space/settings/account"],
  ["settings", "demo", "/space/settings"],
  ["export", "demo", { download: "/space/export" }],
  ["notfound", "demo", "/space/topics/does-not-exist"],
  ["admin", "demo", "/admin"],
  ["admin-invites", "demo", "/admin/invites"],
  ["waitlist", "demo", "/admin/waitlist"],
  ["admin-invites-forbidden", "new", "/admin/invites"],
  ["space-new", "new", "/space"],
  ["review-new", "new", "/space/review"],
  ["topics-new", "new", "/space/topics"],
  ["skills-new", "new", "/space/skills"],
  ["agents-new", "new", "/space/agents"],
  ["keys-new", "new", "/space/settings/keys"],
  ["activity-new", "new", "/space/activity"],
  ["profile-new", "new", "/space/profile"],
  ["admin-new", "new", "/admin"],
  ["privacy", null, "/privacy"],
  ["terms", null, "/terms"],
].filter(([name]) => !only || only.includes(name));

/** Runs in the page: overflow, small targets, unlabeled controls. */
function audit({ isMobile, width }) {
  // The configured width, not innerWidth: on isMobile, content wider than the device makes Chrome zoom out and
  // grow the layout viewport (innerWidth), which would hide the overflow.
  const vw = width;
  const sel = (el) => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && parts.length < 4; e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      const id = e.getAttribute("id"); // not e.id: <input name="id"> shadows form.id
      if (id) { s += `#${id}`; parts.unshift(s); break; }
      const cls = [...e.classList].slice(0, 2).join(".");
      if (cls) s += `.${cls}`;
      parts.unshift(s);
    }
    return parts.join(" > ");
  };
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : true) && !el.closest("details:not([open]) > :not(summary)"); };
  const text = (el) => (el.innerText || el.value || el.getAttribute("aria-label") || el.title || "").replace(/\s+/g, " ").trim().slice(0, 60);

  const scrollWidth = document.documentElement.scrollWidth;
  const over = [...document.querySelectorAll("body *")].filter((el) => {
    if (!visible(el)) return false;
    const r = el.getBoundingClientRect();
    return r.right > vw + 1 || r.left < -1;
  });
  // Report the culprits: overflowing elements none of whose children overflow (leaves), plus the outermost ones.
  const overSet = new Set(over);
  const leaves = over.filter((el) => ![...el.children].some((c) => overSet.has(c)));
  const outer = over.filter((el) => !overSet.has(el.parentElement));
  const describe = (el) => { const r = el.getBoundingClientRect(); return { el: sel(el), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), text: text(el).slice(0, 40) }; };

  const interactive = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=radio], [role=checkbox], [tabindex]:not([tabindex='-1'])")].filter(visible);
  const small = isMobile ? interactive.map((el) => {
    const target = el.matches("input.sr[type=radio]") ? el.labels?.[0] ?? el : el;
    const r = target.getBoundingClientRect();
    if (r.width >= 44 && r.height >= 44) return null;
    const inline = getComputedStyle(el).display === "inline" && el.parentElement && /^(P|LI|SPAN|TD|EM|SMALL)$/.test(el.parentElement.tagName);
    return { el: sel(el), text: text(el), w: Math.round(r.width), h: Math.round(r.height), inline };
  }).filter(Boolean) : [];

  const nameOf = (el) => {
    if (el.getAttribute("aria-label")?.trim()) return el.getAttribute("aria-label");
    const lb = el.getAttribute("aria-labelledby");
    if (lb && lb.split(/\s+/).some((id) => document.getElementById(id)?.textContent.trim())) return "labelledby";
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent.trim()) return "label";
    if (el.closest("label")?.textContent.trim()) return "label";
    if (el.title?.trim()) return el.title;
    return "";
  };
  const unlabeled = [];
  for (const img of document.querySelectorAll("img")) if (visible(img) && !img.hasAttribute("alt")) unlabeled.push({ kind: "img", el: sel(img) });
  for (const svg of document.querySelectorAll("svg[role=img], [role=img]")) if (visible(svg) && !nameOf(svg)) unlabeled.push({ kind: "role=img", el: sel(svg) });
  for (const f of document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea"))
    if (visible(f) && !nameOf(f)) unlabeled.push({ kind: f.tagName.toLowerCase(), el: sel(f), placeholder: f.getAttribute("placeholder") || null });
  for (const b of document.querySelectorAll("button, a[href], [role=button]"))
    if (visible(b) && !b.textContent.trim() && !nameOf(b)) unlabeled.push({ kind: b.tagName.toLowerCase() + " (no name)", el: sel(b) });

  return {
    title: document.title,
    h1: document.querySelector("h1")?.textContent.trim() ?? null,
    scrollWidth, viewportWidth: vw, overflowX: scrollWidth > vw,
    overflowing: [...new Set([...outer, ...leaves])].slice(0, 20).map(describe),
    smallTargets: small.slice(0, 60), smallTargetCount: small.length,
    unlabeled,
    docHeight: document.documentElement.scrollHeight,
  };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
let hops = [];
const report = { base: BASE, at: new Date().toISOString(), pages: [] };
for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
  const contexts = {};
  const ctxFor = async (who) => {
    if (contexts[who ?? "anon"]) return contexts[who ?? "anon"];
    const ctx = await browser.newContext({ ...vp, baseURL: BASE });
    if (who) {
      const isPending = who.startsWith("pending");
      await ctx.addCookies([{ name: isPending ? "spaces_pending" : "spaces_session", value: cookieOf(who === "pending-scenario" ? "pending-" + vpName : who), domain: "localhost", path: "/", httpOnly: true, secure: true, sameSite: "Lax" }]);
    }
    // Never leave localhost: a redirect to WorkOS (sign-in) is replaced by a stub page naming the target.
    const stub = (url) => `<html><head><meta name="viewport" content="width=device-width"></head><body style="font:16px system-ui;padding:40px;overflow-wrap:anywhere"><h1>[stub] external sign-in</h1><p>Redirect to ${url.replace(/[<&]/g, "").replace(/\?.*/, "")}</p></body></html>`;
    await ctx.route((url) => !url.href.startsWith(BASE), (route) => route.fulfill({ status: 200, contentType: "text/html", body: stub(route.request().url()) }));
    // Chromium follows redirects inside the network stack (unrouted), so document requests are resolved here hop by hop;
    // the hops are recorded (entry.hops) and an external Location (WorkOS sign-in) ends on a stub page.
    await ctx.route((url) => url.href.startsWith(BASE), async (route) => {
      if (route.request().resourceType() !== "document") return route.continue();
      let url = route.request().url(), first = null;
      for (let i = 0; i < 6; i++) {
        const res = await route.fetch({ url, maxRedirects: 0 });
        first ??= res;
        const loc = res.headers()["location"];
        if (!(res.status() >= 300 && res.status() < 400 && loc)) return route.fulfill({ response: first }); // all-local chain: let the browser follow it
        hops.push(`${res.status()} ${url.replace(BASE, "")} -> ${loc.replace(BASE, "").replace(/\?.*/, "?…")}`);
        const next = new URL(loc, url).href;
        if (!next.startsWith(BASE)) return route.fulfill({ status: 200, contentType: "text/html", body: stub(next) });
        url = next;
      }
      return route.abort();
    });
    return (contexts[who ?? "anon"] = ctx);
  };
  for (const [name, who, target] of PAGES) {
    const ctx = await ctxFor(who);
    const page = await ctx.newPage();
    const consoleErrors = [], pageErrors = [], failed = [];
    // next dev's HMR websocket is blocked by Chrome's local-network checks: harness noise, not a product error.
    page.on("console", (m) => { if (m.type() === "error" && !/webpack-hmr/.test(m.text())) consoleErrors.push(m.text().slice(0, 300)); });
    page.on("pageerror", (e) => pageErrors.push(String(e.message ?? e).slice(0, 300)));
    page.on("requestfailed", (r) => {
      const error = r.failure()?.errorText;
      // Closing a page or navigation cancels in-flight prefetches and background checks.
      if (error !== "net::ERR_ABORTED") failed.push(`${r.url()} ${error ?? ""}`.slice(0, 200));
    });
    page.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(BASE)) failed.push(`${r.status()} ${r.url().replace(BASE, "")}`); });
    let path = target;
    hops = [];
    const entry = { name, viewport: vpName, who: who ?? "signed-out" };
    try {
      if (target?.download) {
        // A file download, not a page: check status + type + size (no screenshot).
        const res = await ctx.request.get(BASE + target.download);
        const body = await res.body();
        Object.assign(entry, { path: target.download, status: res.status(), firstStatus: res.status(), contentType: res.headers()["content-type"],
          disposition: res.headers()["content-disposition"], bytes: body.length, zip: body.subarray(0, 2).toString() === "PK", consoleErrors, pageErrors, failedRequests: failed });
        report.pages.push(entry);
        console.log(`${vpName.padEnd(7)} ${name.padEnd(20)} ${res.status()} download ${entry.contentType} ${body.length}B`);
        await page.close();
        continue;
      }
      if (target?.path) path = target.path;
      else if (typeof target === "object") {
        await page.goto(target.from, { waitUntil: "networkidle" });
        const links = target.css ? page.locator(target.css) : page.getByRole("link", { name: target.link, exact: true });
        const href = await links.nth(target.nth ?? 0).getAttribute("href");
        path = href.replace(/\?.*$/, "") + (target.suffix ?? (href.includes("?") ? href.slice(href.indexOf("?")) : ""));
      }
      const t0 = Date.now();
      const res = await page.goto(path, { waitUntil: "load", timeout: 60000 });
      if (target?.submit) {
        await page.getByLabel("Invite code", { exact: true }).fill(typeof target.submit === "string" ? target.submit : target.submit[vpName]);
        await page.getByRole("button", { name: "Activate my space" }).click();
      }
      if (target?.select && vp.isMobile) await page.locator(`label[for="${target.select}"]`).click();
      if (target?.mobileClick && vp.isMobile) await page.getByRole("button", { name: target.mobileClick, exact: true }).click();
      if (target?.searchQuery) {
        if (vp.isMobile) await page.getByRole("button", { name: "Search", exact: true }).click();
        else await page.keyboard.press("Control+k");
        await page.getByRole("combobox").fill(target.searchQuery);
        await page.getByRole("option").first().waitFor();
      }
      if (target?.expect) await page.getByText(target.expect).first().waitFor();
      const loadMs = Date.now() - t0;
      await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(400);
      // Status of the first hop (e.g. 307 for a redirect) + of the final document.
      const first = res?.request().redirectedFrom();
      let firstStatus = null;
      for (let r = res?.request(); r; r = r.redirectedFrom()) firstStatus = (await r.response())?.status() ?? firstStatus;
      Object.assign(entry, {
        path, finalUrl: page.url().replace(BASE, ""), status: res?.status() ?? null, firstStatus: hops.length ? Number(hops[0].split(" ")[0]) : first ? firstStatus : res?.status() ?? null,
        redirects: hops.length ? [...hops] : undefined, loadMs, idleMs: Date.now() - t0,
        layoutViewportWidth: await page.evaluate(() => window.innerWidth),
        ...(await page.evaluate(audit, { isMobile: vpName === "mobile", width: vp.viewport.width })),
        consoleErrors, pageErrors, failedRequests: failed,
      });
      await page.screenshot({ path: join(out, `${name}-${vpName}.png`), fullPage: true });
    } catch (e) {
      Object.assign(entry, { path, error: String(e.message ?? e).slice(0, 500), consoleErrors, pageErrors, failedRequests: failed });
    }
    report.pages.push(entry);
    console.log(`${vpName.padEnd(7)} ${name.padEnd(20)} ${String(entry.status ?? "ERR").padEnd(4)} ${String(entry.loadMs ?? "").padStart(5)}ms overflow=${entry.overflowX ?? "?"} small=${entry.smallTargetCount ?? 0} unlabeled=${entry.unlabeled?.length ?? 0} errs=${consoleErrors.length + pageErrors.length}${entry.error ? " ERROR " + entry.error.slice(0, 80) : ""}`);
    await page.close();
  }
  for (const c of Object.values(contexts)) await c.close();
}
await browser.close();
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
console.log(`\nwrote ${report.pages.length} entries to ${join(out, "report.json")}`);
