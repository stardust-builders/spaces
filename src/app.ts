import { BearerTokenAuthenticator } from "./auth.js";
import { migrate, openDb, type Db } from "./db.js";
import { createHandler } from "./handler.js";

let ready: Promise<{ db: Db; handle: (r: Request) => Promise<Response> }> | undefined;

/** Lazily open the DB once per process (serverless-friendly). Migrations run only when AUTO_MIGRATE=1. */
export function getApp() {
  ready ??= (async () => {
    const db = await openDb();
    if (process.env.AUTO_MIGRATE === "1" || !process.env.DATABASE_URL) await migrate(db);
    return { db, handle: createHandler(db, new BearerTokenAuthenticator(db)) };
  })();
  return ready;
}
