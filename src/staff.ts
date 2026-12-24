import type { Db } from "./db.js";
import { controlScope } from "./scope.js";

/** Staff tools that can show a user's notes (the admin CLI's export and tidy) log it here first, so the user sees it
 *  under "Access log" in Activity. Logged before the read, so a crash can't hide it. Metadata only, never note text. */
export const STAFF_TOOL = "staff_access";

export async function logStaffAccess(db: Db, accountId: string, spaceId: string, action: "export" | "tidy") {
  await controlScope(db, { accountId, spaceId }, (tx) => tx.query(
    "insert into calls (account_id, agent_id, client_name, tool, ok, latency_ms, detail) values ($1, 'staff', 'Spaces staff', $2, true, 0, $3)",
    [accountId, STAFF_TOOL, action]));
}
