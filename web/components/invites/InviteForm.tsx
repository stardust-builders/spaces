"use client";

import { useActionState, useRef, useState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { inviteDate, type InviteFeedback, type InviteFormState } from "@/lib/invite-state";

function Feedback({ value, mode }: { value: InviteFeedback | null; mode: "join" | "activate" }) {
  if (!value) return null;
  switch (value.status) {
    case "ok":
      return <>Code is ready to use. It works once, for one account.</>;
    case "used":
      return <p>This code has already been used. If you joined with it, just <a href={mode === "join" ? "/auth/login" : "/auth/logout?next=/activate"}>sign in</a>. Otherwise ask Michael for a new one.</p>;
    case "expired":
      return <>This code expired{value.expiresAt && " on " + inviteDate(value.expiresAt)}. Ask Michael for a fresh one. It only takes him a second.</>;
    case "rate_limited":
      return <>Too many tries. Please wait a minute, then try again.</>;
    case "expired_session":
      return <p>Your sign-in expired. <a href="/auth/login?next=/activate">Sign in again</a> to enter your code.</p>;
    default:
      return <>We couldn't find that code. Check for typos. Codes look like ABCD-2345.</>;
  }
}

export function InviteForm({ mode, initial, action, check }: {
  mode: "join" | "activate";
  initial: { input: string; feedback: InviteFeedback | null };
  action: (state: InviteFormState | null, data: FormData) => Promise<InviteFormState>;
  check?: (input: string) => Promise<InviteFeedback>;
}) {
  const [input, setInput] = useState(initial.input);
  const [blurred, setBlurred] = useState<InviteFormState | null>(null);
  const request = useRef(0);
  const [submitted, submit, submitting] = useActionState(action, null);
  const feedback = submitted?.input === input ? submitted.feedback
    : blurred?.input === input ? blurred.feedback
    : initial.input === input ? initial.feedback : null;
  const error = feedback && feedback.status !== "ok";

  return (
    <>
      {mode === "join" && feedback?.status === "ok" && <p className="invite-chip">Invite from {feedback.inviter}</p>}
      <h1>{mode === "join" ? "You're invited to Spaces" : "Spaces is invite-only for now"}</h1>
      <p className="invite-intro">
        {mode === "join"
          ? "One shared memory for Claude, ChatGPT and your other AI apps. It takes about three minutes to set up."
          : "You're signed in, but your space isn't switched on yet. Enter your invite code to finish setting up."}
      </p>
      <form className="invite-form" action={submit}>
        <label htmlFor="invite-code">{mode === "join" ? "Your invite code" : "Invite code"}</label>
        <input
          id="invite-code" className="input invite-code" name="code" value={input} placeholder="ABCD-2345"
          autoFocus={mode === "join" && !initial.input} autoComplete="off" autoCapitalize="characters"
          spellCheck={false} maxLength={64} required aria-describedby="invite-feedback" aria-invalid={!!error}
          readOnly={submitting}
          onChange={(event) => { request.current++; setInput(event.target.value); setBlurred(null); }}
          onBlur={async () => {
            if (!check || !input.trim() || feedback || submitting) return;
            const current = ++request.current;
            const result = await check(input).catch(() => null);
            if (current === request.current && result) setBlurred({ input, feedback: result });
          }}
        />
        <div id="invite-feedback" role="status" className={error ? "invite-feedback is-error" : "invite-feedback"}>
          <Feedback value={feedback} mode={mode} />
        </div>
        <SubmitButton size="lg" pendingText={mode === "join" ? "Checking your code…" : "Activating…"}>
          {mode === "join" ? "Create my account" : "Activate my space"}
        </SubmitButton>
      </form>
    </>
  );
}
