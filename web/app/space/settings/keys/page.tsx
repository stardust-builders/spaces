import Link from "next/link";
import { requireCtx, inSpace } from "@/lib/space";
import { MCP_URL } from "@/lib/config";
import { ago, shortDate } from "@/lib/format";
import { Badge, Card, CardHeader, Icon } from "@/components/ui";
import { KeyActions, NewKey } from "@/components/space/Forms";

export const metadata = { title: "Access keys · Spaces" };

export default async function Keys() {
  const c = await requireCtx();
  const keys = await inSpace(c, (tx) => tx.query("select id, client_label, created_at, expires_at, last_used_at, revoked_at from api_tokens order by revoked_at nulls first, created_at desc limit 50"));
  const state = (k: any) => k.revoked_at ? "revoked" : k.expires_at && new Date(k.expires_at) < new Date() ? "expired" : "active";
  return (
    <>
      <Link className="morelink" href="/space/settings">← Back to settings</Link>
      <Card className="settings-sec" aria-labelledby="nk-h">
        <CardHeader title={<span id="nk-h">New access key</span>} />
        <div className="card-b">
          <p>Most apps sign in with OAuth and don&apos;t need a key. Keys are for tools that only take a header, like scripts or Claude Code hooks: send <code className="mono">Authorization: Bearer spc_…</code> to <code className="mono">{MCP_URL}</code>.</p>
          <NewKey />
        </div>
      </Card>
      <Card className="settings-sec" aria-labelledby="k-h">
        <CardHeader title={<span id="k-h">Your keys</span>} />
        <div className="card-b">
          {keys.length ? (
            <ul className="keys">
              <li className="key head" aria-hidden="true"><span>Label</span><span>Created</span><span>Last used</span><span>Expires</span><span /></li>
              {keys.map((k: any) => {
                const s = state(k);
                return (
                  <li key={k.id} className={`key${s !== "active" ? " off" : ""}`}>
                    <span className="k-label"><Icon name="key" size={16} />{k.client_label}{s !== "active" && <Badge tone="quiet">{s}</Badge>}</span>
                    <span className="k-cell"><small>Created</small>{ago(k.created_at)}</span>
                    <span className="k-cell"><small>Last used</small>{k.last_used_at ? ago(k.last_used_at) : "never"}</span>
                    <span className="k-cell"><small>{s === "revoked" ? "Revoked" : "Expires"}</small>{s === "revoked" ? ago(k.revoked_at) : k.expires_at ? shortDate(k.expires_at) : "never"}</span>
                    {s === "active" ? <KeyActions id={k.id} label={k.client_label} /> : <span />}
                  </li>
                );
              })}
            </ul>
          ) : <p className="mut sm">No keys yet.</p>}
          <p className="mut sm" style={{ marginTop: 12 }}>Rotating gives you a new key; the old one keeps working for 24 hours so you can swap it without downtime.</p>
        </div>
      </Card>
    </>
  );
}
