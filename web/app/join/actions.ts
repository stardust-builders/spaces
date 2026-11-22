"use server";

import { redirect } from "next/navigation";
import { normalizeCode } from "../../../src/invites";
import { checkInviteForIp } from "@/lib/invites";
import type { InviteFormState } from "@/lib/invite-state";

export async function checkInvite(input: string) {
  return checkInviteForIp(input.slice(0, 64));
}

export async function submitInvite(_state: InviteFormState | null, data: FormData): Promise<InviteFormState> {
  const input = String(data.get("code") ?? "").slice(0, 64);
  const feedback = await checkInviteForIp(input);
  if (feedback.status !== "ok") return { input, feedback };
  redirect("/auth/login?signup=1&invite=" + normalizeCode(input) + "&next=/start");
}
