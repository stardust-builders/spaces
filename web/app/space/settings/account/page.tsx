import { requireCtx } from "@/lib/space";
import { Card, CardHeader } from "@/components/ui";
import { DeleteAccount } from "@/components/space/Forms";
import { SignOutButton } from "@/components/ui/client";

export const metadata = { title: "Account · Spaces" };

export default async function Account() {
  const c = await requireCtx();
  return (
    <>
      <Card className="settings-sec" aria-labelledby="a-h">
        <CardHeader title={<span id="a-h">Account</span>} />
        <div className="card-b">
          <dl className="meta" style={{ marginTop: 0 }}>
            <dt>Name</dt><dd style={{ fontFamily: "inherit" }}>{c.session.name ?? "–"}</dd>
            <dt>Email</dt><dd style={{ fontFamily: "inherit" }}>{c.session.email ?? "–"}</dd>
          </dl>
          <SignOutButton style={{ marginTop: 16 }} />
        </div>
      </Card>
      <Card className="settings-sec danger-zone" aria-labelledby="dz-h">
        <CardHeader title={<span id="dz-h">Danger zone</span>} />
        <div className="card-b">
          <p>Deleting your account removes your space and everything in it, permanently. Export first if you want a copy.</p>
          <DeleteAccount />
        </div>
      </Card>
    </>
  );
}
