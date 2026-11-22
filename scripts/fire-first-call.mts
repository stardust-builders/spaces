// Exercise the real MCP get_context path for the fresh account in scripts/dev-web.mts.
import { pgDb } from "../src/db.js";
import { getContext } from "../src/context.js";
import { logLite, runTool, type CallContext } from "../src/mcp.js";

const port = Number(process.env.PGPORT_DEV ?? 5433);
const db = await pgDb(`postgres://postgres@127.0.0.1:${port}/postgres`);

try {
  const [account] = await db.query<{ account_id: string; space_id: string }>(
    `select a.id account_id, s.id space_id from accounts a join spaces s on s.account_id = a.id
     where a.external_id = $1 and a.email = $2 order by s.created_at limit 1`,
    ["user_new", "new@example.com"],
  );
  if (!account) throw new Error("The new demo account is missing. Use the running dev harness.");

  const principal = {
    accountId: account.account_id,
    spaceId: account.space_id,
    actorAccountId: account.account_id,
    agentClientId: "cursor-desktop",
  };
  const ctx: CallContext = { principal, reportedClient: "cursor/2.0", clientInfo: null };
  await logLite(db, { ...ctx, clientInfo: { name: "cursor-vscode", version: "2.0.0" } }, "initialize", true, null, 0);
  const task = "what do you know about me";
  await runTool(db, ctx, "get_context", { task }, (tx) => getContext(tx, principal, task));
  console.log("Cursor called get_context for new@example.com.");
} finally {
  await db.close();
}
