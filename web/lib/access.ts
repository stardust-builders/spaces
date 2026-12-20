import { inviteOnly } from "../../src/identity";

/** Public wording for how people get in: invite-only beta, or open early access (with the signup cap behind it). */
export const access = () => inviteOnly()
  ? {
    badge: "Invite-only beta", about: "a small, invite-only beta", free: "free during the invite-only beta",
    cta: { label: "Join with invite code", href: "/join" },
    firstStep: { title: "Join with your invite code.", text: "Continue with Google. Your code works once and is just for you." },
    signInLink: true,
  }
  : {
    badge: "Early access", about: "in early access", free: "free during early access",
    // Sign-up and sign-in are the same Google step, so the page offers one button for both (QA, 2026-12-20).
    cta: { label: "Continue with Google", href: "/auth/login" },
    firstStep: { title: "Create your account.", text: "Continue with Google. It's free during early access." },
    signInLink: false,
  };
