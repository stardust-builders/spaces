import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { AdminTabs } from "@/components/admin/AdminTabs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Spaces", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const [waiting] = await db().query<{ count: number }>("select count(*)::int count from waitlist where dismissed_at is null");
  return (
    <div className="admin">
      <header className="admin-h">
        <Link className="logo" href="/admin"><i aria-hidden="true" />Spaces admin</Link>
        <Link className="btn btn-secondary" href="/space">Back to your space</Link>
      </header>
      <AdminTabs waiting={waiting.count} />
      {children}
    </div>
  );
}
