/**
 * npm run e2e:cleanup — delete every leftover E2E test account and everything it owns, then print what is left.
 * Matches ONLY emails of the form e2e+<run>-<tag>@spacesmem.test (see e2e/lib/env.ts E2E_EMAIL_RE); real accounts
 * can't match. Target: E2E_TARGET=prod (default, production Neon from .env.prod.readonly) or local.
 *   --dry-run   list what would be deleted
 */
import { cleanupAll, e2eAccountIds, leftovers } from "./lib/accounts.js";
import { testDb } from "./lib/db.js";
import { TARGET, redact } from "./lib/env.js";

const db = testDb();
try {
  const ids = await e2eAccountIds(db);
  console.log(`[e2e:cleanup] target ${TARGET}: ${ids.length} e2e account(s) found`);
  if (process.argv.includes("--dry-run")) {
    const rows = await db.query("select id, email, created_at from accounts where id = any($1::uuid[]) order by created_at", [ids]);
    console.table(rows);
  } else {
    const n = await cleanupAll(db);
    console.log(`[e2e:cleanup] deleted ${n} account(s)`);
  }
  const left = await leftovers(db);
  console.log(`[e2e:cleanup] leftovers: ${JSON.stringify(left)}`);
  if (!process.argv.includes("--dry-run") && Object.values(left).some((n) => n > 0)) process.exitCode = 1;
} catch (e) {
  console.error("[e2e:cleanup] failed:", redact((e as Error).message));
  process.exitCode = 1;
} finally {
  await db.close();
}
