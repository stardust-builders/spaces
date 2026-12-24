"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireCtx } from "@/lib/space";
import { db } from "@/lib/db";
import { storageBudget } from "@/lib/storage";
import { STORAGE_INTENT } from "@/lib/storage-intent";
import { connectStorage, testConnection } from "../../../src/storage-switch";
import type { ProbeResult } from "../../../src/storage";

/** The intent has been seen: forget it so later visits to /start open as usual. */
export async function clearStorageIntent() {
  (await cookies()).set(STORAGE_INTENT, "", { path: "/", maxAge: 0 });
}

/** Readable checks for a pasted URL. Nothing is written. Null when storage can't be checked right now. */
export async function testStorage(raw: string): Promise<ProbeResult | null> {
  const { p } = await requireCtx("/start?storage=byo");
  if (typeof raw !== "string" || !(await storageBudget(p.accountId))) return null;
  try { return await testConnection(raw.trim(), p); } catch { return null; }
}

/** Move the new space (its starter notes) to the member's database, verified, then delete Spaces' copy. */
export async function moveToOwnStorage(raw: string): Promise<string> {
  const { p, storage } = await requireCtx("/start?storage=byo");
  if (storage) return "";
  if (typeof raw !== "string" || !(await storageBudget(p.accountId))) return "Too many tries. Wait a minute.";
  try {
    await connectStorage(db(), p, raw.trim());
  } catch {
    return "Couldn’t move your space. Nothing changed. Test again, or keep Spaces Hosted.";
  }
  await clearStorageIntent();
  revalidatePath("/space", "layout");
  return "";
}
