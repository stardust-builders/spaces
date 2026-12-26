import { bytes as size } from "@/lib/format";
import { SignOutButton } from "@/components/ui/client";
import { requireCtx, inSpace } from "@/lib/space";
import { db } from "@/lib/db";
import { QUOTAS, RATE } from "../../../../src/config";
import { peek } from "../../../../src/ratelimit";
import { Chevron } from "@/components/ui";
import { DeleteAccountRow, Row, SpaceNameRow } from "@/components/space/SettingsRows";
import "../settings.css";

export const metadata = { title: "Settings · Spaces" };


export default async function Settings() {
  const c = await requireCtx("/space/settings");
  const bytes = await inSpace(c, async (tx) => {
    const [r] = await tx.query<{ bytes: string }>("select coalesce(sum(octet_length(body)),0)::bigint as bytes from revisions where space_id=$1", [c.p.spaceId]);
    return Number(r?.bytes ?? 0);
  });
  const calls = await peek(db(), `acct:${c.p.accountId}:d`, 86400);
  const provider = c.storage;
  const near = bytes / QUOTAS.spaceBytes >= 0.8 || calls / RATE.accountPerDay >= 0.8;
  const name = c.session.name || c.session.email?.split("@")[0] || "You";

  return (
    <div className="settings-page">
      <header><h1>Settings</h1></header>

      <section className="list-card" aria-label="Account">
        <div className="st-row st-who st-static">
          <span className="st-grow"><b>{name}</b>{c.session.email && <small>{c.session.email}</small>}</span>
        </div>
        <SpaceNameRow name={c.spaceName} />
      </section>

      <section className="list-card" aria-label="Your data">
        <Row href="/settings/storage" label="Storage &amp; privacy" value={provider ? `Your ${provider}` : "Spaces Hosted"} />
        <Row href="/space/export" label="Download everything" download />
        <details>
          <summary className="st-row">
            <span className="st-grow">Usage</span>
            {near && <span className="st-val is-warn">Near the limit</span>}
            <span className="st-chev"><Chevron /></span>
          </summary>
          <dl className="st-usage">
            <dt>Storage</dt><dd>{size(bytes)} of {size(QUOTAS.spaceBytes)}</dd>
            <dt>Requests today</dt><dd>{calls.toLocaleString("en-US")} of {RATE.accountPerDay.toLocaleString("en-US")}</dd>
          </dl>
        </details>
        <Row href="/space/settings/keys" label="Access keys" />
      </section>

      <section className="list-card" aria-label="Help">
        <Row href="/docs" label="How Spaces works" />
        <Row href="/privacy" label="Privacy policy" />
        <a className="st-row" href="mailto:support@stardust.builders"><span className="st-grow">Send feedback</span><Chevron /></a>
      </section>

      <section className="list-card" aria-label="Leave">
        <SignOutButton className="st-row">Sign out</SignOutButton>
        <DeleteAccountRow />
      </section>
    </div>
  );
}
