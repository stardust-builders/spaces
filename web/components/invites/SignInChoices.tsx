"use client";

import { useEffect, useState } from "react";

export function SignInChoices({ invite, next, app }: { invite?: string; next: "/start" | "/activate"; app?: string }) {
  const [opening, setOpening] = useState<"google" | "email" | null>(null);
  // Back from the sign-in page restores this page as it was left: make the buttons usable again.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => { if (event.persisted) setOpening(null); };
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);
  const params = new URLSearchParams({ next: app ? `${next}?app=${app}` : next });
  if (invite) {
    params.set("signup", "1");
    params.set("invite", invite);
  }
  const href = "/auth/login?" + params;
  const choice = (method: "google" | "email", label: string, className: string) => (
    <a className={className} href={method === "google" ? href + "&method=google" : href} aria-disabled={opening !== null || undefined}
      onClick={(event) => { if (opening) event.preventDefault(); else setOpening(method); }}>
      {opening === method ? "Opening sign-in…" : label}
    </a>
  );

  return (
    <div className="invite-choices">
      {choice("google", "Continue with Google", "invite-btn invite-btn-primary")}
      {choice("email", "Continue with email", "invite-btn")}
    </div>
  );
}
