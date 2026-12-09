import type { InviteCheck } from "../../src/invites";

export type InviteFeedback = InviteCheck | { status: "rate_limited" | "expired_session" };
export type InviteFormState = { input: string; feedback: InviteFeedback };

export const inviteDate = (date: Date | string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
