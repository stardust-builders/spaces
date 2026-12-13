"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { inviteDate, type InviteFeedback, type InviteFormState } from "@/lib/invite-state";
import { SignInChoices } from "./SignInChoices";

type InviteAction = (state: InviteFormState | null, data: FormData) => Promise<InviteFormState>;

function Feedback({ value, canSignIn }: { value: InviteFeedback | null; canSignIn: boolean }) {
  if (!value) return null;
  switch (value.status) {
    case "ok":
      return <>Your code is ready.</>;
    case "used":
      return <>This code has already been used. {canSignIn ? <>Already joined? <a href="/auth/login">Sign in</a>. Otherwise, ask</> : "Ask"} whoever invited you for a new one.</>;
    case "revoked":
      return <>This invite was cancelled. Ask whoever invited you for a new one.</>;
    case "expired":
      return <>This code expired{value.expiresAt && " on " + inviteDate(value.expiresAt)}. Ask whoever invited you for a new one.</>;
    case "rate_limited":
      return <>Too many tries. Please wait a minute, then try again.</>;
    case "expired_session":
      return <>Please <a href="/activate">sign in again</a> to use your invite.</>;
    default:
      return <>We couldn’t find that code. Check for typos: codes look like ABCD-2345.</>;
  }
}

function signInHref(invite: string, app: string | undefined, method?: string) {
  const params = new URLSearchParams({ next: app ? `/start?app=${app}` : "/start", signup: "1", invite });
  return "/auth/login?" + params + (method === "google" ? "&method=google" : "");
}

export function InviteForm({ mode, initial, action, check, fromLink = false, signInFailed = false, redeem, app, full = false }: {
  mode: "join" | "activate";
  initial: { input: string; feedback: InviteFeedback | null };
  action: InviteAction;
  check?: (input: string) => Promise<InviteFeedback>;
  fromLink?: boolean;
  signInFailed?: boolean;
  /** Already signed in but waiting for a code: the form redeems the code directly, in one tap. */
  redeem?: InviteAction;
  app?: string;
  /** Open signup that reached its cap (not invite-only): say signups are full, the code is the way in now. */
  full?: boolean;
}) {
  const [typed, setInput] = useState<string | null>(null);
  const [blurred, setBlurred] = useState<InviteFormState | null>(null);
  const [leaving, setLeaving] = useState(false);
  const method = useRef<string | undefined>(undefined);
  const request = useRef(0);
  const [submitted, submit, submitting] = useActionState(redeem ?? action, null);
  const input = typed ?? submitted?.input ?? initial.input;
  const checked = submitted?.input === input ? submitted.feedback : null;
  const feedback = checked ?? (blurred?.input === input ? blurred.feedback : initial.input === input ? initial.feedback : null);
  const linkReady = mode === "join" && fromLink && initial.feedback?.status === "ok";
  const error = feedback && feedback.status !== "ok";
  const canSignIn = mode === "join" && !redeem;
  const valid = feedback?.status === "ok";
  const busy = submitting || leaving;
  const signIn = mode === "join" && !redeem;

  // Join: one step, like the mockup. Checking the code and choosing Google or email happen in the same tap.
  useEffect(() => {
    if (signIn && checked?.status === "ok") {
      setLeaving(true);
      location.href = signInHref(input, app, method.current);
    }
  }, [checked, signIn, input, app]);
  // Coming back with the browser's Back button restores this page as it was left: make it usable again.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => { if (event.persisted) setLeaving(false); };
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);

  const field = (readOnly: boolean) => <>
    <label htmlFor="invite-code">Invite code</label>
    <div className={`invite-field${error ? " is-error" : ""}`}>
      <input
        id="invite-code" className="invite-code" name="code" value={input} placeholder="ABCD-2345"
        autoComplete="off" autoCapitalize="characters"
        spellCheck={false} maxLength={64} required aria-describedby="invite-feedback" aria-invalid={!!error}
        readOnly={readOnly || busy}
        onChange={(event) => { request.current++; setInput(event.target.value); setBlurred(null); }}
        onBlur={async (event) => {
          // A submit button press checks the code itself; don't check it twice.
          if (event.relatedTarget instanceof HTMLButtonElement && event.relatedTarget.type === "submit") return;
          if (readOnly || !check || !input.trim() || feedback || busy) return;
          const current = ++request.current;
          const result = await check(input).catch(() => null);
          if (current === request.current && result) setBlurred({ input, feedback: result });
        }}
      />
      {valid && <span className="invite-valid">Valid</span>}
    </div>
  </>;

  const pendingText = leaving ? "Opening sign-in…" : "Checking your code…";
  const message = <div id="invite-feedback" role="status" className={error ? "invite-feedback is-error" : "invite-feedback"}>
    {error && <Feedback value={feedback} canSignIn={canSignIn} />}
  </div>;

  return (
    <>
      {mode === "join" && fromLink && feedback?.status === "ok" && feedback.inviter && <p className="invite-chip">{feedback.inviter} invited you</p>}
      <h1>{mode === "join" ? "Join Spaces" : "Almost there"}</h1>
      <p className="invite-intro">
        {mode === "activate" ? (full ? "Signups are full right now, and you’re on the waitlist. Have an invite code? Enter it to open your space now."
          : "Spaces is invite-only for now. Enter your code to open your space.")
          : full ? (redeem ? "Signups are full right now, and you’re on the waitlist. Have an invite code? Use it to open your space now."
            : "Signups are full right now. Have an invite code? It still gets you in.")
          : redeem ? "Use your invite to open your space." : "One shared memory for all your AI agents."}
      </p>
      {signInFailed && <p className="invite-feedback is-error invite-retry" role="alert">Sign-in didn’t finish. You can try again below.</p>}
      {linkReady && !redeem ? <div className="invite-form">{field(true)}<SignInChoices invite={input} next="/start" app={app} /></div>
        : (
          <form className="invite-form" action={submit}>
            {field(false)}
            {message}
            {signIn ? <div className="invite-choices">
              <button className="invite-btn invite-btn-primary" type="submit" disabled={busy} aria-busy={busy && method.current === "google"} onClick={() => { method.current = "google"; }}>
                {busy && method.current === "google" ? pendingText : "Continue with Google"}</button>
              <button className="invite-btn" type="submit" disabled={busy} aria-busy={busy && method.current === "email"} onClick={() => { method.current = "email"; }}>
                {busy && method.current === "email" ? pendingText : "Continue with email"}</button>
            </div> : <SubmitButton size="lg" pendingText="Opening your space…">
              {redeem ? "Use my invite" : "Open my space"}
            </SubmitButton>}
          </form>
        )}
    </>
  );
}
