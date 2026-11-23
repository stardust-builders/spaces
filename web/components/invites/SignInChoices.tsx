export function SignInChoices({ invite, next, app }: { invite?: string; next: "/start" | "/activate"; app?: string }) {
  const params = new URLSearchParams({ next: app ? `${next}?app=${app}` : next });
  if (invite) {
    params.set("signup", "1");
    params.set("invite", invite);
  }
  const href = "/auth/login?" + params;

  return (
    <div className="invite-choices">
      <a className="invite-btn invite-btn-primary" href={href + "&method=google"}>Continue with Google</a>
      <a className="invite-btn" href={href}>Continue with email</a>
    </div>
  );
}
