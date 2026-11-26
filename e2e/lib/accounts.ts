/**
 * Throwaway test accounts: created through the real library code (src/core.ts createAccount with the Getting Started
 * seed, exactly as a WorkOS signup provisions one) and static `spc_` tokens from src/auth.ts issueToken, one per
 * simulated client label. Only e2e+<run>-<tag>@spacesmem.test emails are ever created, written or deleted.
 */
import { issueToken } from "../../src/auth.js";
import { createAccount } from "../../src/core.js";
import type { Db } from "../../src/db.js";
import { E2E_EMAIL_RE, E2E_EMAIL_SQL_RE, RUN_ID, e2eEmail, redact } from "./env.js";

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

/**
 * Delete every row a test account owns. The e2e-email check runs INSIDE the deleting transaction on rows locked
 * `for update`, so an account can't change email between the check and the delete; ids that aren't e2e accounts
 * are refused (the whole transaction rolls back). Real accounts never match the pattern.
 */
export async function deleteAccounts(db: Db, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const mine = await db.transaction(async (tx) => {
    const rows = await tx.query<{ id: string; email: string | null }>("select id, email from accounts where id = any($1::uuid[]) order by id for update", [ids]);
    const bad = rows.filter((r) => !r.email || !E2E_EMAIL_RE.test(r.email));
    if (bad.length) throw new Error(`refusing to delete non-e2e accounts: ${bad.map((b) => b.id).join(", ")}`);
    const locked = rows.map((r) => r.id);
    if (!locked.length) return locked;
    const q = (sql: string) => tx.query(sql, [locked]);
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
    // Invite codes an e2e account created (local harness only; prod tests never create invites) go with it, so the
    // FK's `on delete set null` never leaves orphaned codes behind.
    await q("delete from invite_codes where created_by = any($1::uuid[]) and redeemed_by is null");
    await tx.query("delete from rate_limits where key like any($1::text[])", [locked.map((id) => `acct:${id}:%`)]);
    await q("delete from spaces where account_id = any($1::uuid[])");
    // Final guard in the statement itself.
    await tx.query("delete from accounts where id = any($1::uuid[]) and email ~ $2", [locked, E2E_EMAIL_SQL_RE]);
    return locked;
  });
  for (const id of mine) created.delete(id);
  return mine.length;
}

/** Accounts created by this process (afterAll in each file). */
export async function cleanupCreated(db: Db): Promise<number> {
  if (process.env.E2E_KEEP === "1") return 0; // debugging: keep accounts for inspection; run `npm run e2e:cleanup` after
  return deleteAccounts(db, [...created]);
}

/**
 * e2e accounts, matched strictly by the e2e email pattern.
 *  scope "run":   this run's accounts only
 *  scope "stale": this run's + any e2e account older than `staleMinutes` (default 120): never another live run's
 *  scope "all":   every e2e account (npm run e2e:cleanup)
 */
export type Scope = "run" | "stale" | "all";
export async function e2eAccountIds(db: Db, scope: Scope = "all", staleMinutes = 120): Promise<string[]> {
  const rows = await db.query<{ id: string; email: string; stale: boolean }>(
    "select id, email, created_at < now() - make_interval(mins => $2) stale from accounts where email ~ $1", [E2E_EMAIL_SQL_RE, staleMinutes]);
  return rows.filter((r) => E2E_EMAIL_RE.test(r.email) && (scope === "all" || r.email.startsWith(`e2e+${RUN_ID}-`) || (scope === "stale" && r.stale))).map((r) => r.id);
}

let waitlistDeleteErrors = 0;

export async function cleanupAll(db: Db, scope: Scope = "all"): Promise<number> {
  const ids = await e2eAccountIds(db, scope);
  // Waitlist rows are keyed by sub/email (no account): remove e2e emails only.
  try {
    if (scope === "all") await db.query("delete from waitlist where email ~ $1", [E2E_EMAIL_SQL_RE]);
    else await db.query("delete from waitlist where email like $1", [`e2e+${RUN_ID}-%`]);
  } catch (e) {
    waitlistDeleteErrors++;
    console.warn("[e2e] waitlist cleanup failed:", redact((e as Error).message));
  }
  let n = 0;
  for (let i = 0; i < ids.length; i += 50) n += await deleteAccounts(db, ids.slice(i, i + 50));
  return n;
}

/** Rows still owned by e2e accounts, per table (for the final zero-leftovers report). */
export async function leftovers(db: Db, scope: Scope = "all"): Promise<Record<string, number>> {
  const ids = await e2eAccountIds(db, scope);
  const out: Record<string, number> = { accounts: ids.length };
  if (waitlistDeleteErrors) out.waitlist_delete_errors = waitlistDeleteErrors;
  for (const t of ["calls", "tool_calls", "agents", "api_tokens", "spaces", "documents", "chunks", "revisions", "topics"]) {
    const [r] = await db.query<{ n: string }>(`select count(*) n from ${t} x where not exists (select 1 from accounts a where a.id = x.account_id)`);
    if (Number(r.n)) out[`orphans_${t}`] = Number(r.n);
  }
  if (!ids.length) return out;
  for (const t of ["spaces", "documents", "revisions", "chunks", "topics", "tool_calls", "calls", "agents", "api_tokens", "librarian_runs", "account_identities"]) {
    const [r] = await db.query<{ n: string }>(`select count(*) n from ${t} where account_id = any($1::uuid[])`, [ids]);
    out[t] = Number(r.n);
  }
  return out;
}
