import { defineConfig } from "vitest/config";

// One run id for every worker: workers inherit process.env from this (main) process.
process.env.E2E_RUN_ID ??= `r${Date.now().toString(36)}`;
const target = (process.env.E2E_TARGET ??= "prod");
// E2E_SUITES: comma list of mcp | web-public | web-app. Defaults: prod = mcp + web-public; local = all three.
const suites = (process.env.E2E_SUITES ?? (target === "prod" ? "mcp,web-public" : "mcp,web-public,web-app")).split(",");
if (target === "prod" && suites.includes("web-app")) throw new Error("web-app flows need a signed-in browser: run them with E2E_TARGET=local");

export default defineConfig({
  test: {
    root: new URL("..", import.meta.url).pathname,
    include: suites.map((s) => `e2e/${s}/**/*.e2e.ts`),
    globalSetup: ["e2e/global-setup.ts"],
    // > 2 x the per-call timeout (30s) so a stalled call can be retried inside one test.
    testTimeout: 150_000,
    hookTimeout: 180_000,
    // Files run one after another: prod rate limits are per IP (300/min) and per account (120/min), and the local
    // PGlite harness is a single session.
    fileParallelism: false,
    sequence: { concurrent: false },
    reporters: ["default"],
  },
});
