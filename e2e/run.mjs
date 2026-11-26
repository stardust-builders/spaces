#!/usr/bin/env node
/**
 * npm run e2e — the whole suite in one command:
 *   1. prod:  MCP protocol/OAuth/memory/indexing/isolation/oddities/perf + public website  (E2E_TARGET=prod)
 *   2. local: signed-in web app flows on the local harness (next dev + PGlite + fake WorkOS) (E2E_TARGET=local, web-app)
 * Each stage cleans up its own test accounts; exit code is non-zero if any stage has a real failure. Known bugs
 * (test.fails) and soft metrics don't fail the run. Flags: --prod-only, --local-only.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const stages = [
  !args.includes("--local-only") && { name: "prod (MCP + public web)", env: { E2E_TARGET: "prod" } },
  !args.includes("--prod-only") && { name: "local (signed-in web app)", env: { E2E_TARGET: "local", E2E_SUITES: "web-app" } },
].filter(Boolean);

const started = Date.now();
const codes = [];
for (const s of stages) {
  console.log(`\n=== e2e stage: ${s.name} ===`);
  const r = spawnSync("npx", ["vitest", "run", "-c", "e2e/vitest.config.ts"], { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...s.env } });
  codes.push([s.name, r.status ?? 1]);
}

// Combined summary from the result files this run wrote.
const dir = join(ROOT, "e2e", "results");
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => join(dir, f)).filter((f) => statSync(f).mtimeMs >= started);
const all = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")).entries.map((e) => ({ ...e, file: f })));
const by = (st) => all.filter((e) => e.status === st);
console.log("\n=== e2e combined ===");
console.log(`pass ${by("pass").length} · fail ${by("fail").length} · known-bug ${by("known-bug").length} · bug-fixed? ${by("bug-fixed?").length} · soft-miss ${by("soft-miss").length} · soft-pass ${by("soft-pass").length}`);
for (const [n, c] of codes) console.log(`  ${c === 0 ? "ok  " : "FAIL"} ${n} (exit ${c})`);
console.log(`results: ${files.map((f) => f.replace(ROOT + "/", "")).join(", ")}`);
process.exit(codes.some(([, c]) => c !== 0) ? 1 : 0);
