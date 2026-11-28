import { BearerTokenAuthenticator } from "./auth.js";
import { migrate, openDb, type Db } from "./db.js";
import { createHandler } from "./handler.js";
import { CompositeAuthenticator, OAuthAuthenticator, oauthConfigFromEnv } from "./oauth.js";

let ready: Promise<{ db: Db; handle: (r: Request) => Promise<Response> }> | undefined;

/** Lazily open the DB once per process (serverless-friendly). Migrations run only when AUTO_MIGRATE=1. */
export function getApp() {
  ready ??= (async () => {
    const db = await openDb({ as: "runtime" });
    // Migrations need the owner (spaces_runtime can't run DDL).
    if (process.env.AUTO_MIGRATE === "1" || !process.env.DATABASE_URL) await migrate(process.env.RUNTIME_DATABASE_URL ? await openDb({ as: "owner" }) : db);
    const oauth = oauthConfigFromEnv();
    const auth = new CompositeAuthenticator(new BearerTokenAuthenticator(db), oauth ? new OAuthAuthenticator(db, oauth) : null);
    return { db, handle: createHandler(db, auth, oauth) };
  })();
  return ready;
}
