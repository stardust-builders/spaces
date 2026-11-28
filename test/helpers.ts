import { pgliteDb, migrate, type Db } from "../src/db.js";
import { createAccount, type Principal } from "../src/core.js";

export async function freshDb(): Promise<Db> {
  if (process.env.TEST_AS_RUNTIME === "1") return (await runtimeDb()).db; // whole suite as the production runtime role
  return ownerDb();
}

async function ownerDb(): Promise<Db> {
  const db = await pgliteDb(); // in-memory
  await migrate(db);
  return db;
}

export async function newPrincipal(db: Db, client = "test-agent"): Promise<Principal> {
  const { accountId, spaceId } = await createAccount(db, { email: `${client}@example.com` });
  return { accountId, spaceId, actorAccountId: accountId, agentClientId: client };
}

/**
 * A database whose session runs as spaces_runtime (migration 010), like production once RUNTIME_DATABASE_URL is set:
 * no RLS bypass, no DDL, note content only inside scoped(). `owner` stays available for test setup and assertions.
 */
export async function runtimeDb(): Promise<{ db: Db; owner: Db }> {
  const owner = await ownerDb();
  const asRuntime = async <T>(fn: () => Promise<T>) => {
    await owner.exec("set role spaces_runtime");
    try { return await fn(); } finally { await owner.exec("reset role"); }
  };
  const db: Db = {
    query: (s, p) => asRuntime(() => owner.query(s, p)),
    exec: (s) => asRuntime(() => owner.exec(s)),
    transaction: (fn) => owner.transaction(async (tx) => {
      await tx.exec("set local role spaces_runtime");
      return fn(tx);
    }),
    close: () => owner.close(),
  };
  return { db, owner };
}
