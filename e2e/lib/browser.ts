import { existsSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

export const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
} as const;

function chromePath(): string | undefined {
  for (const p of [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"])
    if (p && existsSync(p)) return p;
  return undefined; // playwright's own download, if installed
}

export async function launch(): Promise<Browser> {
  return chromium.launch({ executablePath: chromePath(), headless: true });
}

/** Console noise that isn't the app's fault (dev-server HMR, blocked third-party in headless). */
const NOISE = /webpack-hmr|\[HMR\]|\[Fast Refresh\]|Download the React DevTools|favicon\.ico/i;

export interface PageWatch { errors: string[]; requests: string[] }
export function watch(page: Page): PageWatch {
  const w: PageWatch = { errors: [], requests: [] };
  page.on("pageerror", (e) => w.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !NOISE.test(m.text())) w.errors.push(`console: ${m.text().slice(0, 300)}`); });
  page.on("request", (r) => w.requests.push(r.url()));
  return w;
}

/** Layout lint at the current viewport: horizontal overflow, small tap targets (mobile), unlabeled controls. */
export async function lint(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const overflow = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;
    const offenders = overflow > 1 ? [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > vw + 1)
      .slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className?.toString().split(" ")[0] ?? ""}`) : [];
    const small = [...document.querySelectorAll("a, button, input, select, textarea, [role=button]")].filter((e) => {
      const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && (r.height < 44 || r.width < 44) && !(e as HTMLElement).closest("p, li:not(nav li)");
    }).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent ?? (e as HTMLInputElement).placeholder ?? "").trim().slice(0, 24)}" ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
    const unlabeled = [...document.querySelectorAll("img:not([alt]), button:not([aria-label]):empty, input:not([type=hidden]):not([aria-label]):not([id])")].length;
    return { overflow, offenders, small, unlabeled, title: document.title };
  });
}

export async function newContext(b: Browser, vp: keyof typeof VIEWPORTS, extra: Parameters<Browser["newContext"]>[0] = {}): Promise<BrowserContext> {
  return b.newContext({ ...VIEWPORTS[vp], ...extra });
}

/** page.goto that records a navigation stall (timeout) as a reliability soft-miss and retries once. */
export async function goto(page: Page, url: string, opts: Parameters<Page["goto"]>[1] = {}) {
  try {
    return await page.goto(url, opts);
  } catch (e) {
    const msg = (e as Error).message ?? "";
    if (!/Timeout \d+ms exceeded/.test(msg)) throw e;
    const { record } = await import("./report.js");
    record({ suite: "reliability", name: "web navigation stalled, retried once", status: "soft-miss", evidence: `${url}: ${msg.split("\n")[0]}` });
    return page.goto(url, opts);
  }
}
