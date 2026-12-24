import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { issueToken, revokeToken, rotateToken } from "../src/auth.js";
import { createAccount, exportSpace } from "../src/core.js";
import { migrate, openDb, scoped } from "../src/db.js";
import { ensureIndex } from "../src/retrieval.js";
import { adminEmails, generateCodes, inviteLink, publicWebUrl } from "../src/invites.js";
import { librarianConfig, tidy } from "../src/librarian.js";
import { logStaffAccess } from "../src/staff.js";

/** Usage:
 *  admin migrate
 *  admin create-account <email>                 -> prints account id
 *  admin invite ["note"] [--days <days|never>] [--count <n>] -> prints invite links
 *  admin issue-token <account-id> <client-label> -> prints bearer token (shown once)
 *  admin rotate-token <token-id> <account-id> -> new key; old one expires in 24h
 *  admin revoke-token <token>
 *  admin export <account-id> <out-dir>
 *  admin tidy <account-id>                    -> run the librarian on that space now (needs model credentials)
 *  admin librarian-cost                       -> librarian spend this month, per day
 *  admin reindex [account-id]                 -> rebuild the search index (e.g. to add embeddings after EMBEDDINGS=gateway)
 */
const [cmd, a, b] = process.argv.slice(2);
const db = await openDb();
try {
  await migrate(db);
  if (cmd === "migrate") console.log("migrated");
  else if (cmd === "create-account") console.log(JSON.stringify(await createAccount(db, { email: a, gettingStarted: true })));
  else if (cmd === "invite") {
    const args = process.argv.slice(3);
    const note = args[0] && !args[0].startsWith("--") ? args.shift() : undefined;
    const options: { expiresInDays?: number | null; count?: number } = {};
    while (args.length) {
      const option = args.shift();
      const value = args.shift();
      if (option === "--days" && value) options.expiresInDays = value === "never" ? null : Number(value);
      else if (option === "--count" && value) options.count = Number(value);
      else throw new Error("Usage: admin invite [note] [--days <days|never>] [--count <n>]");
    }
    const [admin] = await db.query<{ id: string }>(
      "select id from accounts where lower(email)=any($1::text[]) order by array_position($1::text[],lower(email)), created_at limit 1",
      [adminEmails()]);
    if (!admin) throw new Error("No account matches ADMIN_EMAILS.");
    for (const code of await generateCodes(db, { ...options, createdBy: admin.id, note })) console.log(inviteLink(publicWebUrl(), code));
  }
  else if (cmd === "issue-token") console.log(await issueToken(db, a, b ?? "unnamed"));
  else if (cmd === "rotate-token") console.log((await rotateToken(db, a, b)) ?? "not found (args: <token-id> <account-id>)");
  else if (cmd === "revoke-token") console.log((await revokeToken(db, a)) ? "revoked" : "not found");
  else if (cmd === "export") {
    const [sp] = await db.query("select id from spaces where account_id=$1 order by created_at limit 1", [a]);
    if (!sp) throw new Error("No such account.");
    await logStaffAccess(db, a, sp.id, "export");
    const principal = { accountId: a, spaceId: sp.id, actorAccountId: a, agentClientId: "cli" };
    const files = await scoped(db, principal, tx => exportSpace(tx, principal));
    for (const [p, c] of Object.entries(files)) { const f = join(b ?? "export", p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
    console.log(`exported ${Object.keys(files).length} files to ${b ?? "export"}`);
  } else if (cmd === "tidy") {
    const [sp] = await db.query("select id from spaces where account_id=$1 order by created_at limit 1", [a]);
    if (!sp) throw new Error("No such account.");
    await logStaffAccess(db, a, sp.id, "tidy");
    if (!process.env.LIBRARIAN) process.env.LIBRARIAN = "on";
    console.log(JSON.stringify(await tidy(db, { accountId: a, spaceId: sp.id, actorAccountId: a, agentClientId: "cli" }, "manual"), null, 1));
  } else if (cmd === "reindex") {
    const spaces = await db.query<{ id: string; account_id: string }>("select id, account_id from spaces where ($1::uuid is null or account_id=$1)", [a ?? null]);
    for (const s of spaces) {
      const p = { accountId: s.account_id, spaceId: s.id, actorAccountId: s.account_id, agentClientId: "cli" };
      const n = await scoped(db, p, async tx => {
        await tx.query("update documents set indexed_revision=null where space_id=$1", [s.id]);
        return ensureIndex(tx, p);
      });
      console.log(`space ${s.id}: reindexed ${n} documents`);
    }
  } else if (cmd === "librarian-cost") {
    const rows = await db.query(
      `select to_char(date_trunc('day', started_at), 'YYYY-MM-DD') day, count(*)::int runs, sum(calls)::int calls,
              sum(input_tokens)::int input, sum(output_tokens)::int output, sum(cache_read_tokens)::int cache_read, round(sum(cost_usd), 4)::float usd
         from librarian_runs where started_at >= date_trunc('month', now()) group by 1 order by 1`);
    console.table(rows);
    const month = rows.reduce((s: number, r: any) => s + r.usd, 0);
    const cfg = await librarianConfig(db);
    console.log(`month: $${month.toFixed(4)} of $${cfg.monthlyUsd} cap · per space $${cfg.spaceDailyUsd}/day, $${cfg.spaceMonthlyUsd}/month · model ${cfg.model} · ${cfg.enabled ? "on" : "off"}`);
  } else console.log("commands: migrate | create-account <email> | invite [note] [--days <days|never>] [--count <n>] | issue-token <account> <client> | rotate-token <token-id> <account> | revoke-token <token> | export <account> <dir> | tidy <account> | librarian-cost | reindex [account]");
} finally {
  await db.close();
}
