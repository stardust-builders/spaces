/**
 * 6a. Public website (prod: https://spacesmem.com; local: next dev). Signed-out pages at phone and desktop size:
 * 200, title, no console/page errors, no horizontal overflow at 390px (AGENTS.md), tap targets (soft), sign-in /
 * sign-up redirect to WorkOS with PKCE, /join?code=INVALID, text endpoints, legacy hosts, no third-party trackers.
 * Nothing here signs in or creates invites.
 */
import { afterAll, beforeAll, describe, expect } from "vitest";
import type { Browser } from "playwright-core";
import { IS_PROD, WEB_BASE } from "../lib/env.js";
import { goto, launch, lint, newContext, watch } from "../lib/browser.js";
import { check, soft } from "../lib/report.js";

let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(async () => { await browser?.close(); });

const PAGES: [string, string, RegExp][] = [
  ["landing", "/", /Spaces/],
  ["docs (connect guide)", "/docs", /connect|Claude|ChatGPT/i],
  ["privacy", "/privacy", /privacy/i],
  ["terms", "/terms", /terms/i],
  ["join", "/join", /invite/i],
  ["activate (signed out)", "/activate", /invite|code|sign in/i],
];
const FIRST_PARTY = (u: string) => {
  const h = new URL(u).hostname;
  return h === new URL(WEB_BASE).hostname || h === "localhost" || h.endsWith(".vercel.app") || u.startsWith("data:") || u.startsWith("blob:");
};

for (const vp of ["mobile", "desktop"] as const) {
  describe(`public pages @ ${vp}`, () => {
    for (const [name, path, re] of PAGES) {
      check(`${vp}: ${name} ${path} -> 200, content, no console errors, no overflow`, async () => {
        const ctx = await newContext(browser, vp);
        const page = await ctx.newPage();
        const w = watch(page);
        try {
          const res = await goto(page, `${WEB_BASE}${path}`, { waitUntil: "networkidle", timeout: 45_000 });
          expect(res?.status(), path).toBe(200);
          await expect.poll(() => page.locator("body").innerText(), { timeout: 10_000 }).toMatch(re);
          const l = await lint(page);
          expect(l.title, "document title").toBeTruthy();
          expect(w.errors, w.errors.join(" | ")).toEqual([]);
          expect(l.overflow, `horizontal overflow ${l.overflow}px: ${l.offenders.join(", ")}`).toBeLessThanOrEqual(1);
          const third = [...new Set(w.requests.filter((u) => /^https?:/.test(u) && !FIRST_PARTY(u)).map((u) => new URL(u).hostname))];
          expect(third, `third-party requests: ${third.join(", ")}`).toEqual([]);
          if (vp === "mobile") soft(`${name}: tap targets >= 44px`, l.small.length === 0, l.small.slice(0, 6).join("; ") || "ok", { small: l.small });
          return `title "${l.title}"`;
        } finally { await ctx.close(); }
      });
    }
  });
}

describe("invites and sign-in", () => {
  check("/join?code=INVALID explains the code wasn't found and keeps the code editable", async () => {
    const ctx = await newContext(browser, "mobile");
    const page = await ctx.newPage();
    const w = watch(page);
    try {
      const res = await goto(page, `${WEB_BASE}/join?code=ZZZZ-9999`, { waitUntil: "networkidle" });
      expect(res?.status()).toBe(200);
      await expect.poll(() => page.locator("main").innerText(), { timeout: 10_000 }).toMatch(/couldn.t find|not valid|no longer valid/i);
      await expect(page.getByLabel(/invite code/i).inputValue()).resolves.toMatch(/ZZZZ.?9999/i);
      expect(w.errors).toEqual([]);
    } finally { await ctx.close(); }
  });

  check("/auth/login redirects to WorkOS authorize with PKCE S256 and our callback; sign-up adds screen_hint", async () => {
    for (const q of ["", "?signup=1"]) {
      const r = await fetch(`${WEB_BASE}/auth/login${q}`, { redirect: "manual" });
      expect([302, 303, 307]).toContain(r.status);
      const loc = new URL(r.headers.get("location")!);
      if (IS_PROD) expect(loc.origin).toBe("https://api.workos.com");
      expect(loc.pathname).toBe("/user_management/authorize");
      expect(loc.searchParams.get("code_challenge_method")).toBe("S256");
      expect(loc.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
      expect(loc.searchParams.get("redirect_uri")).toBe(`${WEB_BASE}/auth/callback`);
      expect(loc.searchParams.get("state")).toBeTruthy();
      if (q) expect(loc.searchParams.get("screen_hint")).toBe("sign-up");
      expect(r.headers.get("set-cookie") ?? "").toMatch(/spaces_pkce=.*HttpOnly/i);
    }
  });

  check("landing 'Sign in' leads to the identity provider (AuthKit) — stops before any login", async () => {
    if (!IS_PROD) return "local: covered by web-app flows with fake WorkOS";
    const ctx = await newContext(browser, "desktop");
    const page = await ctx.newPage();
    try {
      await goto(page, `${WEB_BASE}/`, { waitUntil: "domcontentloaded" });
      const link = page.getByRole("link", { name: /^sign in$/i }).first();
      await expect(link.count()).resolves.toBeGreaterThan(0);
      await Promise.all([page.waitForURL((u) => !u.href.startsWith(WEB_BASE), { timeout: 30_000 }), link.click()]);
      const host = new URL(page.url()).hostname;
      expect(host).toMatch(/authkit\.app$|workos\.com$/);
      return `ended at ${host}`;
    } finally { await ctx.close(); }
  });

  check("/space signed out -> redirected to sign-in or join (never a 500)", async () => {
    const r = await fetch(`${WEB_BASE}/space`, { redirect: "manual" });
    expect([302, 303, 307, 308]).toContain(r.status);
    expect(r.headers.get("location")).toMatch(/\/(join|auth\/login|activate)|^\/$|\/$/);
  });
});

describe("text endpoints, 404, legacy hosts", () => {
  check("/connect.txt and /setup.txt point agents at the primary MCP URL", async () => {
    for (const p of ["/connect.txt", "/setup.txt"]) {
      const r = await fetch(`${WEB_BASE}${p}`);
      expect(r.status, p).toBe(200);
      const t = await r.text();
      if (IS_PROD) expect(t, p).toContain("https://mcp.spacesmem.com/mcp");
      expect(t, p).not.toMatch(/stardust\.builders/);
    }
  });

  check("unknown page -> 404 page (not 500)", async () => {
    const r = await fetch(`${WEB_BASE}/definitely-not-a-page-${Date.now()}`);
    expect(r.status).toBe(404);
  });

  check("legacy hosts still answer (directory listings + old links must keep working)", async () => {
    if (!IS_PROD) return "local: n/a";
    const out: string[] = [];
    for (const u of ["https://stardust.builders/", "https://spaces.stardust.builders/health", "https://mcp.stardust.builders/health"]) {
      const r = await fetch(u, { redirect: "follow" });
      expect(r.status, u).toBeLessThan(400);
      out.push(`${u} -> ${r.status} ${r.url}`);
    }
    return out.join("; ");
  });

  check("new copy uses spacesmem.com (landing and docs don't send people to stardust.builders)", async () => {
    for (const p of ["/", "/docs"]) {
      const html = await (await fetch(`${WEB_BASE}${p}`)).text();
      expect(html, p).not.toMatch(/https?:\/\/(spaces\.|mcp\.)?stardust\.builders/);
    }
  });
});
