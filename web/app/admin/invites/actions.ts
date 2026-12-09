"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import type { Result } from "@/lib/result";
import type { InviteCreation, ShareableInvite } from "@/lib/admin-invite-state";
import { DEFAULT_INVITE_DAYS, formatCode, generateCodes, inviteLink, revokeCode } from "../../../../src/invites";
import { inviteBaseUrl } from "@/lib/invites";

async function create(createdBy: string, note: string, expiresInDays: number | null, count: number): Promise<InviteCreation> {
  const codes = await generateCodes(db(), { createdBy, note, expiresInDays, count });
  const base = inviteBaseUrl();
  const invites: ShareableInvite[] = codes.map((code) => {
    const link = inviteLink(base, code);
    return { code: formatCode(code), link, message: "Hi! Here's your invite to Spaces, a shared memory for your AI apps: " + link + " (the code works once, and it's just for you)." };
  });
  revalidatePath("/admin/invites");
  return { invites };
}

export async function createInvites(_state: InviteCreation, data: FormData): Promise<InviteCreation> {
  const session = await requireAdmin("/admin/invites");
  const note = String(data.get("note") ?? "");
  const days = data.get("expires") ?? String(DEFAULT_INVITE_DAYS);
  const count = Number(data.get("count") ?? 1);
  if ((days !== "never" && days !== "14" && days !== "30") || ![1, 5, 10].includes(count)) {
    return { invites: [], error: "Choose a valid expiry and number of codes." };
  }
  return create(session.accountId, note, days === "never" ? null : Number(days), count);
}

export async function revokeInvite(data: FormData): Promise<Result> {
  await requireAdmin("/admin/invites");
  if (!await revokeCode(db(), String(data.get("code") ?? "").slice(0, 64))) {
    return { ok: false, message: "Only unused invites can be revoked." };
  }
  revalidatePath("/admin/invites");
  return { ok: true, message: "Invite revoked." };
}

export async function createWaitlistInvite(sub: string): Promise<InviteCreation> {
  const session = await requireAdmin("/admin/waitlist");
  const [waiting] = await db().query<{ email: string | null }>("select email from waitlist where sub=$1 and dismissed_at is null", [sub]);
  if (!waiting?.email) return { invites: [], error: "This waitlist entry is no longer available." };
  return create(session.accountId, waiting.email, DEFAULT_INVITE_DAYS, 1);
}

export async function dismissWaitlist(data: FormData): Promise<Result> {
  await requireAdmin("/admin/waitlist");
  const rows = await db().query("update waitlist set dismissed_at=now() where sub=$1 and dismissed_at is null returning sub",
    [String(data.get("sub") ?? "")]);
  revalidatePath("/admin", "layout");
  return { ok: !!rows.length, message: rows.length ? "Waitlist entry dismissed." : "This entry is already off the waitlist." };
}
