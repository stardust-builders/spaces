import { listWaiting, requireAdmin } from "@/lib/admin";
import { WaitlistTable } from "@/components/admin/WaitlistTable";

export const metadata = { title: "Waitlist · Spaces admin" };

export default async function Waitlist() {
  await requireAdmin("/admin/waitlist");
  const rows = await listWaiting();
  return (
    <main id="main" className="admin-invites">
      <h1>Waitlist</h1>
      <p className="mut">People who signed in without an invite code.</p>
      <div className="card admin-waitlist">
        <WaitlistTable rows={rows} />
      </div>
    </main>
  );
}
