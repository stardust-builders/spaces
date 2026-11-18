import { pgliteDb, migrate, type Db } from "../src/db.js";
import { createAccount, type Principal } from "../src/core.js";

export async function freshDb(): Promise<Db> {
  const db = await pgliteDb(); // in-memory
  await migrate(db);
  return db;
}

export async function newPrincipal(db: Db, client = "test-agent"): Promise<Principal> {
  const { accountId, spaceId } = await createAccount(db, { email: `${client}@example.com` });
  return { accountId, spaceId, actorAccountId: accountId, agentClientId: client };
}
