import type { WaitlistEntry } from "@/lib/admin";
import { inviteDate } from "@/lib/invite-state";
import { waitlistClient } from "../../../src/invites";
import { WaitlistActions } from "./InviteControls";

export function WaitlistTable({ rows }: { rows: WaitlistEntry[] }) {
  if (!rows.length) return <p className="admin-invite-empty mut">Nobody is waiting for an invite right now.</p>;

  return (
    <table className="tbl admin-invite-table" aria-label="Waitlist">
      <thead><tr><th scope="col">Email</th><th scope="col">Source</th><th scope="col">First seen</th><th scope="col">Actions</th></tr></thead>
      <tbody>
        {rows.map((row) => {
          const source = row.source === "web" ? "Via website" : "Via " + (waitlistClient(row.source, row.client_name) ?? "an AI app");
          return (
            <tr key={row.sub}>
              <td data-label="Email">{row.email || "Email unavailable"}</td>
              <td data-label="Source">{source}</td>
              <td data-label="First seen">{inviteDate(row.first_seen)}</td>
              <td className="admin-action-cell"><WaitlistActions sub={row.sub} hasEmail={!!row.email} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
