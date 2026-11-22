import "server-only";
import { db } from "./db";
import { newestSetupNote, parseSetup, type SetupStep } from "../../src/onboarding";
import type { Db } from "../../src/db";
import { entryTitle, noteHref } from "./note-links";
import type { ConnectApp } from "../../src/connect-apps";

export const setupHref = (step: SetupStep, app?: ConnectApp) => `/start?step=${step}${app ? `&app=${app}` : ""}`;

export async function getSetup(accountId: string) {
  const [row] = await db().query<{ onboarding: unknown }>("select onboarding from accounts where id=$1", [accountId]);
  return parseSetup(row?.onboarding);
}

export async function setupPreview(tx: Db, since: string, app?: ConnectApp) {
  const note = await newestSetupNote(tx, since, app);
  return note && { ...note, title: note.title || entryTitle(note.text), href: noteHref(note.slug, note.id) };
}
