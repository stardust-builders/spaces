"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireCtx } from "@/lib/space";
import { db } from "@/lib/db";
import { storageBudget } from "@/lib/storage";
import { STORAGE_INTENT } from "@/lib/storage-intent";
import { connectStorage, disconnectStorage, storageDetails, testConnection, updateStorageUrl } from "../../../../src/storage-switch";
import type { Health, ProbeResult } from "../../../../src/storage";

const BUSY = "Too many tries. Wait a minute.";

function refresh() {
  revalidatePath("/space", "layout");
  revalidatePath("/settings/storage");
}

/** "Start with your own database" brought a member here: it has done its job. */
export async function clearIntent() {
  (await cookies()).set(STORAGE_INTENT, "", { path: "/", maxAge: 0 });
}

/** Readable checks for a new URL. Nothing is written. Null when it can't be checked right now. */
export async function testUrl(raw: string): Promise<ProbeResult | null> {
  const { p } = await requireCtx("/settings/storage");
  if (typeof raw !== "string" || !(await storageBudget(p.accountId))) return null;
  try { return await testConnection(raw.trim(), p); } catch { return null; }
}

/** Live check of the connected database. */
export async function checkHealth(): Promise<Health | null> {
  const { p } = await requireCtx("/settings/storage");
  if (!(await storageBudget(p.accountId))) return null;
  const details = await storageDetails(db(), p);
  if (details?.health.ok) refresh();
  return details?.health ?? null;
}

/** New URL for the same database (e.g. a changed password). Returns an error message, or "" when saved. */
export async function updateUrl(raw: string): Promise<string> {
  const { p, storage } = await requireCtx("/settings/storage");
  if (!storage) return "Your notes are stored by Spaces. Connect a database instead.";
  if (typeof raw !== "string" || !raw.trim()) return "Paste the new connection URL first.";
  if (!(await storageBudget(p.accountId))) return BUSY;
  try {
    await updateStorageUrl(db(), p, raw.trim());
  } catch {
    return "Couldn’t use that URL. It must open the same database. Your saved URL is unchanged.";
  }
  refresh();
  return "";
}

export async function changeStorage(action: string, raw: string, confirmed: boolean) {
  const { p } = await requireCtx("/settings/storage");
  if (confirmed !== true) return "Confirm the storage change first.";
  if (action === "connect" && !(await storageBudget(p.accountId))) return BUSY;
  try {
    if (action === "connect") await connectStorage(db(), p, typeof raw === "string" ? raw.trim() : "");
    else if (action === "disconnect") await disconnectStorage(db(), p);
    else return "Unknown action.";
    refresh();
    return "";
  } catch {
    return action === "connect"
      ? "Couldn’t move your notes. Nothing changed. Test the connection to see why."
      : "Couldn’t switch back. Refresh to check.";
  }
}
