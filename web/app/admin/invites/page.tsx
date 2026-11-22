import Link from "next/link";
import { listWaiting, requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { takeParam } from "@/lib/invites";
import { inviteDate } from "@/lib/invite-state";
import { InviteRowActions, NewInvite } from "@/components/admin/InviteControls";
import { WaitlistTable } from "@/components/admin/WaitlistTable";
import { formatCode, inviteLink, listInvites, normalizeCode, publicWebUrl } from "../../../../src/invites";

export const metadata = { title: "Invites · Spaces admin" };

const filters = [
  { key: "all", text: "All" },
  { key: "ok", text: "Unused" },
  { key: "used", text: "Used" },
  { key: "expired", text: "Expired" },
] as const;
const labels = { ok: "Unused", used: "Used", expired: "Expired", revoked: "Revoked" };

export default async function Invites({ searchParams }: { searchParams: Promise<{ status?: string | string[]; renew?: string | string[] }> }) {
  await requireAdmin("/admin/invites");
  const params = await searchParams;
  const [invites, waiting] = await Promise.all([listInvites(db()), listWaiting(3)]);
  const filter = filters.find(({ key }) => key === takeParam(params.status))?.key ?? "all";
  const counts = { ok: 0, used: 0, expired: 0, revoked: 0 };
  for (const invite of invites) counts[invite.status]++;
  const rows = invites.filter(({ status }) => filter === "all" || status === filter || (filter === "expired" && status === "revoked"));
  const renew = normalizeCode(takeParam(params.renew) ?? "");
  const note = invites.find(({ code, status }) => code === renew && status === "expired")?.note;
  const base = process.env.PUBLIC_BASE_URL || publicWebUrl();

  return (
    <main id="main" className="admin-invites">
      <h1>Invites</h1>
      <div className="kpis admin-invite-kpis">
        {[
          ["Created", invites.length], ["Used", counts.used], ["Unused", counts.ok], ["Expired / revoked", counts.expired + counts.revoked],
        ].map(([title, n]) => <div key={title}><span>{title}</span><b>{n}</b></div>)}
      </div>
      <div className="admin-invite-grid">
        <NewInvite note={note} key={renew} />
        <div className="admin-invite-list">
          <section className="card" aria-labelledby="all-invites">
            <header className="admin-invite-h">
              <h2 id="all-invites">Invite codes</h2>
              <nav className="invite-next" aria-label="Filter invites">
                {filters.map(({ key, text }) => <Link key={key} className={"btn " + (filter === key ? "btn-primary" : "btn-secondary")}
                  href={key === "all" ? "/admin/invites" : "/admin/invites?status=" + key} aria-current={filter === key ? "page" : undefined}>{text}</Link>)}
              </nav>
            </header>
            {rows.length ? (
              <table className="tbl admin-invite-table" aria-labelledby="all-invites">
                <thead><tr><th scope="col">Code</th><th scope="col">For</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col">Expires</th><th scope="col">Actions</th></tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.code}>
                      <td data-label="Code" className="mono">{formatCode(row.code)}</td>
                      <td data-label="For">{row.note || "—"}</td>
                      <td data-label="Status">
                        <span className="badge">{labels[row.status]}</span>
                        {row.redeemed_at && <div className="mut sm">{[row.redeemed_email, inviteDate(row.redeemed_at)].filter(Boolean).join(" · ")}</div>}
                      </td>
                      <td data-label="Created">{inviteDate(row.created_at)}</td>
                      <td data-label="Expires">{row.expires_at ? inviteDate(row.expires_at) : "Never"}</td>
                      <td className="admin-action-cell">
                        {row.status === "ok" && <InviteRowActions code={formatCode(row.code)} link={inviteLink(base, row.code)} />}
                        {row.status === "expired" && <Link className="btn btn-ghost" href={"/admin/invites?renew=" + formatCode(row.code) + "#new-invite"}>Make a new one</Link>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="admin-invite-empty mut">No invites in this view.</p>}
          </section>
          <section className="card" aria-labelledby="waiting">
            <header className="admin-invite-h">
              <h2 id="waiting">Waitlist</h2>
              <Link className="btn btn-ghost" href="/admin/waitlist">View waitlist</Link>
            </header>
            <WaitlistTable rows={waiting} />
          </section>
        </div>
      </div>
    </main>
  );
}
