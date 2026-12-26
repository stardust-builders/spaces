import { SignOutButton } from "@/components/ui/client";

export function SignedInAccount({ email, next }: { email?: string | null; next?: string }) {
  return (
    <div className="invite-account">
      {email && <span>Signed in as <strong>{email}</strong></span>}
      <SignOutButton className="invite-signout" next={next} />
    </div>
  );
}
