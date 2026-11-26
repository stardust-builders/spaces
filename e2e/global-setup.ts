/**
 * Before the run: check the DB is reachable, remove e2e accounts left by crashed earlier runs, and (local target)
 * start the harness: PGlite socket DB + next dev (scripts/dev-web.mts), fake WorkOS, and the MCP server.
 * After the run: delete every e2e account (strict email pattern), verify zero leftovers, merge and print results.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cleanupAll, leftovers } from "./lib/accounts.js";
import { testDb } from "./lib/db.js";
import { IS_PROD, ROOT, RUN_ID, TARGET, redact } from "./lib/env.js";
import { startHarness, stopHarness } from "./lib/harness.js";
import type { Entry } from "./lib/report.js";

export default async function setup() {
  const suites = (process.env.E2E_SUITES ?? (IS_PROD ? "mcp,web-public" : "mcp,web-public,web-app")).split(",");
  if (!IS_PROD) await startHarness({ mcp: suites.includes("mcp") || suites.includes("web-app"), web: true });
  const db = testDb();
  try {
    await db.query("select 1");
    // Only accounts older than 2h: a parallel run's live accounts are never touched.
    const stale = await cleanupAll(db, "stale");
    if (stale) console.log(`[e2e] removed ${stale} stale e2e account(s) from earlier runs`);
  } catch (e) {
    await stopHarness();
    throw new Error(`[e2e] database not reachable (${TARGET}): ${redact((e as Error).message)}`);
  }
  console.log(`[e2e] run ${RUN_ID} · target ${TARGET} · suites ${suites.join(",")}`);

  return async () => {
    let left: Record<string, number> = {};
    try {
      const n = process.env.E2E_KEEP === "1" ? 0 : await cleanupAll(db, "stale");
      left = await leftovers(db, "run");
      console.log(`[e2e] cleanup: deleted ${n} e2e account(s); leftovers ${JSON.stringify(left)}`);
    } catch (e) {
      console.error("[e2e] CLEANUP FAILED — run `npm run e2e:cleanup`:", redact((e as Error).message));
      process.exitCode = 1;
    } finally {
      await db.close();
      await stopHarness();
    }
    summarize(left);
    const bad = Object.entries(left).filter(([k, v]) => v > 0 && !(k === "accounts" && process.env.E2E_KEEP === "1"));
    if (bad.length) {
      console.error(`[e2e] LEFTOVERS: ${JSON.stringify(Object.fromEntries(bad))}: run \`npm run e2e:cleanup\``);
      process.exitCode = 1;
    }
    if (process.exitCode === 1 && !bad.length) console.error("[e2e] teardown failed");
  };
}

function summarize(left: Record<string, number>) {
  const dir = join(ROOT, "e2e", "results", `.run-${RUN_ID}`);
  const entries: Entry[] = existsSync(dir)
    ? readdirSync(dir).flatMap((f) => readFileSync(join(dir, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)))
    : [];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = { run: RUN_ID, target: TARGET, at: new Date().toISOString(), leftovers: left, entries };
  mkdirSync(join(ROOT, "e2e", "results"), { recursive: true });
  const file = join(ROOT, "e2e", "results", `${stamp}-${TARGET}.json`);
  writeFileSync(file, JSON.stringify(out, null, 1));
  rmSync(dir, { recursive: true, force: true });

  const count = (s: string) => entries.filter((e) => e.status === s).length;
  console.log(`\n[e2e] ===== ${TARGET} summary (run ${RUN_ID}) =====`);
  console.log(`pass ${count("pass")} · fail ${count("fail")} · known-bug ${count("known-bug")} · bug-fixed? ${count("bug-fixed?")} · soft-pass ${count("soft-pass")} · soft-miss ${count("soft-miss")}`);
  for (const e of entries.filter((x) => !["pass", "metric", "soft-pass"].includes(x.status)))
    console.log(`  ${e.status.padEnd(10)} ${e.suite} › ${e.id ? `[${e.id}] ` : ""}${e.name}${e.evidence ? `\n             ${e.evidence.slice(0, 300)}` : ""}`);
  for (const m of entries.filter((x) => x.status === "metric" && (x.data as any)?.table)) {
    console.log(`\n${m.name}`);
    console.table((m.data as any).table);
  }
  console.log(`results: ${file}\n`);
}
