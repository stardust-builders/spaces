export function SignInChoices({ invite, next }: { invite?: string; next: "/start" | "/activate" }) {
  const params = new URLSearchParams({ next });
  if (invite) {
    params.set("signup", "1");
    params.set("invite", invite);
  }
  const href = "/auth/login?" + params;

  return (
    <div className="invite-choices">
      <a className="btn btn-primary btn-lg" href={href + "&method=google"}>Continue with Google</a>
      <a className="btn btn-secondary btn-lg" href={href}>Continue with email and password</a>
    </div>
  );
}
