import { inviteOnly } from "../../src/identity";

/** Public wording for how people get in: invite-only beta, or open early access (with the signup cap behind it). */
export const access = () => inviteOnly()
  ? { badge: "Invite-only beta", about: "a small, invite-only beta", free: "free during the invite-only beta" }
  : { badge: "Early access", about: "in early access", free: "free during early access" };
