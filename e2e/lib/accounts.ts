/**
 * Throwaway test accounts: created through the real library code (src/core.ts createAccount with the Getting Started
 * seed, exactly as a WorkOS signup provisions one) and static `spc_` tokens from src/auth.ts issueToken, one per
 * simulated client label. Only e2e+<run>-<tag>@spacesmem.test emails are ever created, written or deleted.
 */
import { issueToken } from "../../src/auth.js";
import { createAccount } from "../../src/core.js";
import type { Db } from "../../src/db.js";
import { E2E_EMAIL_RE, E2E_EMAIL_SQL_RE, RUN_ID, e2eEmail } from "./env.js";

export interface TestAccount { email: string; accountId: string; spaceId: string; tokens: Record<string, string> }

const created = new Set<string>();

/**
 * The production librarian (an LLM tidy pass, billed via AI Gateway) starts once a space has >= 10 new notes. Tests
 * must not spend money, so each test space gets a zero-cost `running` librarian_runs row dated in the future: the
 * librarian's "already running" gate then skips this space (before any model call) for the whole run. The row costs
 * $0 so it does not move the global or per-space spend caps, and it is deleted with the account.
 */
async function guardLibrarian(db: Db, a: { accountId: string; spaceId: string }) {
  await db.query(
    "insert into librarian_runs (account_id, space_id, trigger, model, status, started_at) values ($1,$2,'manual','e2e-guard','running', now() + interval '2 days')",
    [a.accountId, a.spaceId]);
}

export async function createTestAccount(db: Db, tag: string, clients: string[] = ["e2e-agent-a"], opts: { gettingStarted?: boolean } = {}): Promise<TestAccount> {
  const email = e2eEmail(tag);
  const { accountId, spaceId } = await createAccount(db, { email, gettingStarted: opts.gettingStarted ?? true });
  created.add(accountId);
  await guardLibrarian(db, { accountId, spaceId });
  const tokens: Record<string, string> = {};
  for (const c of clients) tokens[c] = await issueToken(db, accountId, c, 1); // 1-day expiry: a leak is short-lived
  return { email, accountId, spaceId, tokens };
}

/** Delete every row a test account owns. Refuses any account whose email is not an e2e address. */
export async function deleteAccounts(db: Db, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const rows = await db.query<{ id: string; email: string | null }>("select id, email from accounts where id = any($1::uuid[])", [ids]);
  const bad = rows.filter((r) => !r.email || !E2E_EMAIL_RE.test(r.email));
  if (bad.length) throw new Error(`refusing to delete non-e2e accounts: ${bad.map((b) => b.id).join(", ")}`);
  const mine = rows.map((r) => r.id);
  if (!mine.length) return 0;
  await db.transaction(async (tx) => {
    const q = (sql: string) => tx.query(sql, [mine]);
    await q("delete from chunks where account_id = any($1::uuid[])");
    await q("delete from librarian_runs where account_id = any($1::uuid[])");
    await q("delete from revisions where account_id = any($1::uuid[])");
    await q("delete from documents where account_id = any($1::uuid[])");
    await q("update topics set parent_id=null, merged_into=null where account_id = any($1::uuid[])");
    await q("delete from topics where account_id = any($1::uuid[])");
    await q("delete from api_tokens where account_id = any($1::uuid[])");
    await q("delete from agents where account_id = any($1::uuid[])");
    await q("delete from tool_calls where account_id = any($1::uuid[])");
    await q("delete from calls where account_id = any($1::uuid[])");
    await q("delete from account_identities where account_id = any($1::uuid[])");
    await tx.query("delete from rate_limits where key like any($1::text[])", [mine.map((id) => `acct:${id}:%`)]);
    await q("delete from spaces where account_id = any($1::uuid[])");
    await q("delete from accounts where id = any($1::uuid[])");
  });
  for (const id of mine) created.delete(id);
  return mine.length;
}

/** Accounts created by this process (afterAll in each file). */
export async function cleanupCreated(db: Db): Promise<number> {
  if (process.env.E2E_KEEP === "1") return 0; // debugging: keep accounts for inspection; run `npm run e2e:cleanup` after
  return deleteAccounts(db, [...created]);
}

/** Every e2e account, optionally only this run's. Matched strictly by the e2e email pattern. */
export async function e2eAccountIds(db: Db, onlyThisRun = false): Promise<string[]> {
  const rows = await db.query<{ id: string; email: string }>("select id, email from accounts where email ~ $1", [E2E_EMAIL_SQL_RE]);
  return rows.filter((r) => E2E_EMAIL_RE.test(r.email) && (!onlyThisRun || r.email.startsWith(`e2e+${RUN_ID}-`))).map((r) => r.id);
}

export async function cleanupAll(db: Db, onlyThisRun = false): Promise<number> {
  const ids = await e2eAccountIds(db, onlyThisRun);
  // Waitlist rows are keyed by sub/email (no account): remove e2e emails only.
  await db.query("delete from waitlist where email ~ $1", [E2E_EMAIL_SQL_RE]).catch(() => {});
  let n = 0;
  for (let i = 0; i < ids.length; i += 50) n += await deleteAccounts(db, ids.slice(i, i + 50));
  return n;
}

/** Rows still owned by e2e accounts, per table (for the final zero-leftovers report). */
export async function leftovers(db: Db): Promise<Record<string, number>> {
  const ids = await e2eAccountIds(db);
  const out: Record<string, number> = { accounts: ids.length };
  if (!ids.length) return out;
  for (const t of ["spaces", "documents", "revisions", "chunks", "topics", "tool_calls", "calls", "agents", "api_tokens", "librarian_runs", "account_identities"]) {
    const [r] = await db.query<{ n: string }>(`select count(*) n from ${t} where account_id = any($1::uuid[])`, [ids]);
    out[t] = Number(r.n);
  }
  return out;
}
