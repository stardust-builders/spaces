"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCtx } from "@/lib/space";
import { answerNamePrompt, safeStartPath } from "../../../src/name-prompt";

export async function submitNamePrompt(signup: boolean, form: FormData) {
  const { p } = await requireCtx(signup ? "/start" : "/space");
  const name = form.get("name");
  await answerNamePrompt(db(), p, form.has("skip") || typeof name !== "string" ? "" : name);
  redirect(signup ? safeStartPath(form.get("next")) : "/space");
}
