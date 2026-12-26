import { requireCtx, inControl } from "@/lib/space";
import { ago, shortDate } from "@/lib/format";
import { Badge, Card, CardHeader } from "@/components/ui";
import { KeyActions, NewKey } from "@/components/space/Forms";

export const metadata = { title: "Access keys · Spaces" };

export default async function Keys() {
  const c = await requireCtx();
  const keys = await inControl(c, (tx) => tx.query("select id, client_label, created_at, expires_at, last_used_at, revoked_at from api_tokens order by revoked_at nulls first, created_at desc limit 50"));
  const state = (k: any) => k.revoked_at ? "revoked" : k.expires_at && new Date(k.expires_at) < new Date() ? "expired" : "active";
  return (
    <>
      <div className="settings-sec">
        <p>Only for apps that ask for a key. See the <a className="textlink" href="/docs#manual-setup">setup guide</a>.</p>
        <NewKey />
      </div>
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
                    <span className="k-label">{k.client_label}{s !== "active" && <Badge tone="quiet">{s}</Badge>}</span>
                    <span className="k-cell hide-m">{ago(k.created_at)}</span>
                    <span className="k-cell"><small>Last used</small>{k.last_used_at ? ago(k.last_used_at) : "never"}</span>
                    <span className="k-cell"><small>{s === "revoked" ? "Revoked" : "Expires"}</small>{s === "revoked" ? ago(k.revoked_at) : k.expires_at ? shortDate(k.expires_at) : "never"}</span>
                    {s === "active" ? <KeyActions id={k.id} label={k.client_label} /> : <span />}
                  </li>
                );
              })}
            </ul>
          ) : <p className="mut sm">No keys yet.</p>}
          {keys.some((k: any) => state(k) === "active") && <p className="mut sm">After you rotate a key, the old one works for 24 more hours.</p>}
        </div>
      </Card>
    </>
  );
}
