"use server";

import { checkInviteForIp } from "@/lib/invites";
import type { InviteFormState } from "@/lib/invite-state";

export async function checkInvite(input: string) {
  return checkInviteForIp(input.slice(0, 64));
}

export async function submitInvite(_state: InviteFormState | null, data: FormData): Promise<InviteFormState> {
  const input = String(data.get("code") ?? "").slice(0, 64);
  const feedback = await checkInviteForIp(input);
  return { input, feedback };
}
