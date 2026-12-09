import { BearerTokenAuthenticator } from "./auth.js";
import { migrate, openDb, type Db } from "./db.js";
import { createHandler } from "./handler.js";
import { CompositeAuthenticator, OAuthAuthenticator, oauthConfigFromEnv } from "./oauth.js";

let ready: Promise<{ db: Db; handle: (r: Request) => Promise<Response> }> | undefined;

/** Open the DB once per process. Migrate automatically for embedded local databases. */
export function getApp() {
  ready ??= (async () => {
    const { AUTO_MIGRATE, DATABASE_URL, RUNTIME_DATABASE_URL } = process.env;
    const embedded = !DATABASE_URL && !RUNTIME_DATABASE_URL;
    const autoMigrate = AUTO_MIGRATE === "1";
    if (autoMigrate && RUNTIME_DATABASE_URL && !DATABASE_URL) {
      throw new Error("AUTO_MIGRATE requires the owner connection in DATABASE_URL.");
    }
    const db = await openDb({ as: "runtime" });
    if (autoMigrate && RUNTIME_DATABASE_URL) {
      const owner = await openDb({ as: "owner" });
      try {
        await migrate(owner);
      } finally {
        await owner.close();
      }
    } else if (autoMigrate || embedded) {
      await migrate(db);
    }
    const oauth = oauthConfigFromEnv();
    const auth = new CompositeAuthenticator(new BearerTokenAuthenticator(db), oauth ? new OAuthAuthenticator(db, oauth) : null);
    return { db, handle: createHandler(db, auth, oauth) };
  })();
  return ready;
}
