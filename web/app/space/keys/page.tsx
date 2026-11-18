import { requireCtx, inSpace, ago } from "@/lib/space";
import { KeyForm } from "@/components/SpaceUi";
import { Danger } from "@/components/SpaceUi";
import { createKey, revokeKey, rotateKey } from "../actions";
import { MCP_URL } from "@/lib/config";

export default async function Keys() {
  const c = await requireCtx();
  const keys = await inSpace(c, (tx) => tx.query("select id, client_label, created_at, expires_at, last_used_at, revoked_at from api_tokens order by revoked_at nulls first, created_at desc limit 50"));
  const state = (k: any) => k.revoked_at ? "revoked" : k.expires_at && new Date(k.expires_at) < new Date() ? "expired" : "active";
  return (
    <div className="wrap">
      <header className="ph1"><h1 className="serif">Access keys</h1>
        <p className="mut">Most apps sign in with OAuth and need no key. Keys are for tools that only take a header, like Claude Code hooks or scripts. Keys expire after 90 days; rotate to get a new one (the old one keeps working for 24 hours).</p></header>
      <section className="doc"><div className="dh"><h2 className="serif">New key</h2></div>
        <KeyForm action={createKey} label="Create key" />
        <p className="mut sm" style={{ marginTop: 10 }}>Use it as <code>Authorization: Bearer spc_…</code> against <code>{MCP_URL}</code>.</p>
      </section>
      {keys.length > 0 && (
        <table className="hist wide">
          <thead><tr><th>Label</th><th>Status</th><th>Created</th><th>Last used</th><th>Expires</th><th /></tr></thead>
          <tbody>
            {keys.map((k: any) => (
              <tr key={k.id} className={state(k) !== "active" ? "dim" : ""}>
                <td>{k.client_label}</td>
                <td><span className={`pill ${state(k) === "active" ? "confirmed" : ""}`}>{state(k)}</span></td>
                <td className="mut">{ago(k.created_at)}</td>
                <td className="mut">{k.last_used_at ? ago(k.last_used_at) : "never"}</td>
                <td className="mut">{k.expires_at ? new Date(k.expires_at).toISOString().slice(0, 10) : "never"}</td>
                <td>{state(k) === "active" && (<div className="acts">
                  <KeyForm action={rotateKey} id={k.id} label="Rotate" />
                  <form action={revokeKey}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="back" value="/space/keys" />
                    <Danger question={`Revoke “${k.client_label}”? Anything using it stops working immediately.`}>Revoke</Danger></form>
                </div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
