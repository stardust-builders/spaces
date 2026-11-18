import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { issueToken, revokeToken, rotateToken } from "../src/auth.js";
import { createAccount, exportSpace } from "../src/core.js";
import { migrate, openDb } from "../src/db.js";

/** Usage:
 *  admin migrate
 *  admin create-account <email>                 -> prints account id
 *  admin issue-token <account-id> <client-label> -> prints bearer token (shown once)
 *  admin rotate-token <token-id> <account-id> -> new key; old one expires in 24h
 *  admin revoke-token <token>
 *  admin export <account-id> <out-dir>
 */
const [cmd, a, b] = process.argv.slice(2);
const db = await openDb();
try {
  await migrate(db);
  if (cmd === "migrate") console.log("migrated");
  else if (cmd === "create-account") console.log(JSON.stringify(await createAccount(db, { email: a })));
  else if (cmd === "issue-token") console.log(await issueToken(db, a, b ?? "unnamed"));
  else if (cmd === "rotate-token") console.log((await rotateToken(db, a, b)) ?? "not found (args: <token-id> <account-id>)");
  else if (cmd === "revoke-token") console.log((await revokeToken(db, a)) ? "revoked" : "not found");
  else if (cmd === "export") {
    const [sp] = await db.query("select id from spaces where account_id=$1 order by created_at limit 1", [a]);
    const files = await exportSpace(db, { accountId: a, spaceId: sp.id, actorAccountId: a, agentClientId: "cli" });
    for (const [p, c] of Object.entries(files)) { const f = join(b ?? "export", p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
    console.log(`exported ${Object.keys(files).length} files to ${b ?? "export"}`);
  } else console.log("commands: migrate | create-account <email> | issue-token <account> <client> | rotate-token <token-id> <account> | revoke-token <token> | export <account> <dir>");
} finally {
  await db.close();
}
