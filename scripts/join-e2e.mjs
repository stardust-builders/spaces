// End-to-end walk through every signup / join / activate path against the local harness.
// Needs: scripts/dev-web.mts (DB), scripts/fake-workos.mjs, and next dev with WORKOS_API_URL=http://localhost:3199.
//   node scripts/join-e2e.mjs [outDir]
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../web/package.json", import.meta.url));
const pg = require("pg");
const B = process.env.BASE ?? "http://localhost:3100";
const FW = process.env.FAKE_WORKOS ?? "http://localhost:3199";
const out = process.argv[2] ?? "/tmp/join-e2e";
mkdirSync(out, { recursive: true });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/postgres" });
await db.connect();
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
async function newCode() {
  const code = Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
  const [admin] = (await db.query("select id from accounts where email='demo@example.com'")).rows;
  await db.query("insert into invite_codes (code, created_by, note, expires_at) values ($1,$2,'e2e',now()+interval '30 days')", [code, admin.id]);
  return code.slice(0, 4) + "-" + code.slice(4);
}
const redeemedBy = async (code) => (await db.query("select a.email from invite_codes i left join accounts a on a.id=i.redeemed_by where i.code=$1", [code.replace("-", "")])).rows[0]?.email ?? null;
const as = (email, cancel = false) => fetch(FW + "/next", { method: "POST", body: JSON.stringify({ email, cancel }) });
let n = 0;
const uniq = (tag) => `${tag}${Date.now().toString(36)}${n++}@example.com`;

// A fresh client IP per flow, so the per-IP invite rate limits don't leak between flows.
const ip = () => ({ "x-forwarded-for": `10.${n % 250}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const results = [];
const errors = [];
async function flow(name, vp, fn) {
  const c = await browser.newContext(vp === "mobile"
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL: B, extraHTTPHeaders: ip() }
    : { viewport: { width: 1280, height: 760 }, baseURL: B, extraHTTPHeaders: ip() });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/webpack-hmr|Failed to load resource|caret-color|hydrated but some attributes/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  try {
    const note = await fn(p, c);
    results.push({ name, ok: true, note: note ?? "" }); console.log("PASS", name, note ?? "");
  } catch (e) {
    results.push({ name, ok: false, note: String(e.message).split("\n")[0] }); console.log("FAIL", name, "—", String(e.message).split("\n")[0], "@", p.url());
  }
  await p.screenshot({ path: `${out}/${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${vp}.png` }).catch(() => {});
  await c.close();
}
const expectPath = async (p, re, timeout = 15000) => { await p.waitForURL((u) => re.test(u.pathname + u.search), { timeout }); return new URL(p.url()).pathname + new URL(p.url()).search; };
const text = (p) => p.locator("main").innerText();
const has = async (p, re) => { await p.locator("main").filter({ hasText: re }).waitFor({ timeout: 8000 }); };
const signIn = async (c, email) => { // sign in without an invite as an existing account
  const p = await c.newPage(); await as(email); await p.goto("/auth/login"); await p.waitForLoadState(); await p.close();
};

for (const vp of ["desktop", "mobile"]) {
  await flow("link + Google → new space", vp, async (p) => {
    const code = await newCode(); const email = uniq("g");
    await as(email);
    await p.goto(`/join?code=${code}`);
    await has(p, /\w+ invited you/);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    const at = await expectPath(p, /^\/start/);
    if (await redeemedBy(code) !== email) throw new Error("code not redeemed by " + email);
    return at;
  });

  await flow("link + email → new space", vp, async (p) => {
    const code = await newCode(); const email = uniq("e");
    await as(email);
    await p.goto(`/join?code=${code.toLowerCase()}`);
    await p.getByRole("link", { name: "Continue with email" }).click();
    return expectPath(p, /^\/start/);
  });

  await flow("typed code + Google", vp, async (p) => {
    const code = await newCode(); const email = uniq("t");
    await as(email);
    await p.goto("/join");
    await p.getByLabel("Invite code").fill(code.toLowerCase().replace("-", " "));
    await p.getByRole("button", { name: "Continue with Google" }).click();
    const at = await expectPath(p, /^\/start/);
    if (await redeemedBy(code) !== email) throw new Error("code not redeemed");
    return at;
  });

  await flow("typed code + Enter key", vp, async (p) => {
    const code = await newCode(); await as(uniq("k"));
    await p.goto("/join");
    await p.getByLabel("Invite code").fill(code);
    await p.getByLabel("Invite code").press("Enter");
    return expectPath(p, /^\/start/);
  });

  await flow("typed bad code → error → fix → continue", vp, async (p) => {
    const code = await newCode(); await as(uniq("f"));
    await p.goto("/join");
    await p.getByLabel("Invite code").fill("WXYZ-2345");
    await p.getByRole("button", { name: "Continue with email" }).click();
    await has(p, /couldn.t find that code/);
    await p.getByLabel("Invite code").fill(code);
    await p.getByRole("button", { name: "Continue with email" }).click();
    return expectPath(p, /^\/start/);
  });

  for (const [label, code, re] of [["used", "P2KW-9HCN", /already been used/], ["expired", "B4RT-7YEV", /expired/], ["revoked", "Z3NF-6PWM", /cancelled|no longer valid|couldn.t find/], ["garbage", "hello", /couldn.t find/]]) {
    await flow(`link with ${label} code shows why`, vp, async (p) => {
      await p.goto(`/join?code=${code}`);
      await has(p, re);
      // The code stays editable right there: fix it and carry on.
      const good = await newCode(); await as(uniq("l"));
      await p.getByLabel("Invite code").fill(good);
      await p.getByRole("button", { name: "Continue with Google" }).click();
      return expectPath(p, /^\/start/);
    });
  }

  await flow("link, cancel at provider → retry works", vp, async (p) => {
    const code = await newCode(); const email = uniq("c");
    await as(email, true);
    await p.goto(`/join?code=${code}`);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    await expectPath(p, /^\/join\?/);
    await has(p, /Sign-in didn.t finish/);
    await as(email);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    return expectPath(p, /^\/start/);
  });

  await flow("no invite: Sign in as new person → activate → code", vp, async (p) => {
    const code = await newCode(); await as(uniq("w"));
    await p.goto("/");
    await p.getByRole("link", { name: "Sign in" }).click();
    await expectPath(p, /^\/activate/);
    await p.getByLabel("Invite code").fill("WXYZ-2345");
    await p.getByRole("button", { name: "Open my space" }).click();
    await has(p, /couldn.t find/);
    await p.getByLabel("Invite code").fill(code);
    await p.getByRole("button", { name: "Open my space" }).click();
    return expectPath(p, /^\/start/);
  });

  await flow("waitlisted person opens invite link → one tap", vp, async (p) => {
    const code = await newCode(); await as(uniq("p"));
    await p.goto("/auth/login");
    await expectPath(p, /^\/activate/);
    await p.goto(`/join?code=${code}`);
    await p.getByRole("button", { name: "Use my invite" }).click();
    return expectPath(p, /^\/start/);
  });

  await flow("waitlisted person types code on /join", vp, async (p) => {
    const code = await newCode(); await as(uniq("q"));
    await p.goto("/auth/login");
    await expectPath(p, /^\/activate/);
    await p.goto("/join");
    await p.getByLabel("Invite code").fill(code);
    await p.getByRole("button", { name: "Use my invite" }).click();
    return expectPath(p, /^\/start/);
  });

  await flow("waitlisted person signs out from /join", vp, async (p) => {
    const code = await newCode(); await as(uniq("o"));
    await p.goto("/auth/login");
    await expectPath(p, /^\/activate/);
    await p.goto(`/join?code=${code}`);
    await p.getByRole("button", { name: "Not you?" }).click();
    const at = await expectPath(p, /^\/join\?code=/);
    await p.getByRole("link", { name: "Continue with Google" }).waitFor();
    return at;
  });

  await flow("existing member opens invite link → own space, code untouched", vp, async (p) => {
    const code = await newCode(); await as("demo@example.com");
    await p.goto(`/join?code=${code}`);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    const at = await expectPath(p, /^\/(space|start)/);
    if (!at.startsWith("/space")) throw new Error("went to " + at + " instead of /space");
    if (await redeemedBy(code)) throw new Error("code consumed by an existing member");
    return at;
  });

  await flow("signed-in member visits /join → their space", vp, async (p, c) => {
    await signIn(c, "demo@example.com");
    await p.goto("/join?code=K7QM-4TXD");
    return expectPath(p, /^\/space/);
  });

  await flow("new member mid-setup visits /join → setup", vp, async (p, c) => {
    const code = await newCode(); const email = uniq("m"); await as(email);
    await p.goto(`/join?code=${code}`);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    await expectPath(p, /^\/start/);
    await p.goto("/join");
    return expectPath(p, /^\/(start|space)/);
  });

  await flow("returning new member signs in again → lands somewhere sane", vp, async (p) => {
    const code = await newCode(); const email = uniq("r"); await as(email);
    await p.goto(`/join?code=${code}`);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    await expectPath(p, /^\/start/);
    await p.context().clearCookies();
    await p.goto("/");
    await p.getByRole("link", { name: "Sign in" }).click();
    return expectPath(p, /^\/(start|space)/);
  });

  await flow("/activate signed out → sign-in choices", vp, async (p) => {
    await p.goto("/activate");
    await has(p, /Sign in to continue/);
    await as(uniq("s"));
    await p.getByRole("link", { name: "Continue with Google" }).click();
    return expectPath(p, /^\/activate/);
  });

  await flow("invite link reused after joining shows used + sign in", vp, async (p, c) => {
    const code = await newCode(); const email = uniq("u"); await as(email);
    await p.goto(`/join?code=${code}`);
    await p.getByRole("link", { name: "Continue with Google" }).click();
    await expectPath(p, /^\/start/);
    await c.clearCookies();
    await p.goto(`/join?code=${code}`);
    await has(p, /already been used/);
    await p.getByRole("link", { name: "Sign in" }).click();
    return expectPath(p, /^\/(start|space)/);
  });

  await flow("/invite alias keeps the code", vp, async (p) => {
    const code = await newCode();
    await p.goto(`/invite?code=${code}`);
    await expectPath(p, /^\/join\?code=/);
    await p.getByRole("link", { name: "Continue with Google" }).waitFor();
  });

  await flow("waitlisted person, bad then good code on /join", vp, async (p) => {
    const code = await newCode(); await as(uniq("b"));
    await p.goto("/auth/login");
    await expectPath(p, /^\/activate/);
    await p.goto("/join");
    await p.getByLabel("Invite code").fill("P2KW-9HCN");
    await p.getByRole("button", { name: "Use my invite" }).click();
    await has(p, /already been used/);
    await p.getByLabel("Invite code").fill(code);
    await p.getByRole("button", { name: "Use my invite" }).click();
    return expectPath(p, /^\/start/);
  });

  await flow("sign-in cookie lost mid sign-in → back to the invite", vp, async (p) => {
    // The callback arrives without the PKCE cookie (expired, other browser): the invite in state brings them back.
    await p.goto("/auth/callback?state=abc.K7QM4TXD&code=x");
    await expectPath(p, /^\/join\?code=K7QM/);
    await has(p, /Sign-in didn.t finish/);
  });

  await flow("from= name chip on bare /join", vp, async (p) => {
    await p.goto("/join?from=noa");
    await has(p, /Noa invited you/);
  });
}

writeFileSync(`${out}/results.json`, JSON.stringify({ results, errors }, null, 2));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed`);
if (errors.length) console.log("console/page errors:\n" + [...new Set(errors)].join("\n"));
await browser.close(); await db.end();
