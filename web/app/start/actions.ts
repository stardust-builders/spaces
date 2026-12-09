"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { updateSetup } from "../../../src/onboarding";

export async function dismissSetup() {
  const session = await getSession();
  if (!session) return;
  await updateSetup(db(), session.accountId, { action: "skip" });
  revalidatePath("/space", "layout");
}
