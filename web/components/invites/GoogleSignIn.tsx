"use client";

import { useEffect, useState } from "react";

export function GoogleSignIn({ invite, next, app }: { invite?: string; next: "/start" | "/activate"; app?: string }) {
  const [opening, setOpening] = useState(false);
  // Back from the sign-in page restores this page as it was left.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => { if (event.persisted) setOpening(false); };
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);
  const params = new URLSearchParams({ next: app ? `${next}?app=${app}` : next });
  if (invite) params.set("invite", invite);

  return (
    <div className="invite-choices">
      <a className="invite-btn invite-btn-primary" href={"/auth/login?" + params} aria-disabled={opening || undefined}
        onClick={(event) => { if (opening) event.preventDefault(); else setOpening(true); }}>
        {opening ? "Opening sign-in…" : "Continue with Google"}
      </a>
    </div>
  );
}
