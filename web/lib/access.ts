import { inviteOnly } from "../../src/identity";

/** Public wording for how people get in: invite-only beta, or open early access (with the signup cap behind it). */
export const access = () => inviteOnly()
  ? {
    badge: "Invite-only beta", about: "a small, invite-only beta", free: "free during the invite-only beta",
    cta: { label: "Join with invite code", href: "/join" },
    firstStep: { title: "Join with your invite code.", text: "Sign in with Google or an email and password. Your code works once and is just for you." },
  }
  : {
    badge: "Early access", about: "in early access", free: "free during early access",
    cta: { label: "Get started free", href: "/auth/login?signup=1" },
    firstStep: { title: "Create your account.", text: "Sign up with Google or an email and password. It's free during early access." },
  };
