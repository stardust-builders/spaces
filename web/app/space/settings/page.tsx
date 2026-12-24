import type { ReactNode } from "react";
import { bytes as size } from "@/lib/format";
import Link from "next/link";
import { SignOutButton } from "@/components/ui/client";
import { requireCtx, inSpace } from "@/lib/space";
import { db } from "@/lib/db";
import { QUOTAS, RATE } from "../../../../src/config";
import { peek } from "../../../../src/ratelimit";
import { Chevron, DeleteAccountLink, SpaceNameRow } from "@/components/space/SettingsRows";
import "../settings.css";

export const metadata = { title: "Settings · Spaces" };


function Row({ href, label, value, download }: { href: string; label: string; value?: ReactNode; download?: boolean }) {
  const inner = <><span className="st-grow">{label}</span>{value && <span className="st-val">{value}</span>}<Chevron /></>;
  return download
    ? <a className="st-row" href={href} download>{inner}</a>
    : <Link className="st-row" href={href}>{inner}</Link>;
}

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
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <div className="settings-page">
      <header><h1>Settings</h1></header>

      <section aria-labelledby="st-account">
        <h2 id="st-account">Account</h2>
        <div className="st-card">
          <div className="st-row st-who st-static">
            <span className="st-avatar" aria-hidden="true">{initial}</span>
            <span className="st-grow"><b>{name}</b>{c.session.email && <small>{c.session.email}</small>}</span>
          </div>
          <SpaceNameRow name={c.spaceName} />
          <div className="st-row st-static"><span className="st-grow">Plan</span><span className="st-val">Free early access</span></div>
        </div>
      </section>

      <section aria-labelledby="st-data">
        <h2 id="st-data">Your data</h2>
        <div className="st-card">
          <Row href="/settings/storage" label="Storage &amp; privacy" value={provider
            ? <span className="zdr-val"><span className="zdr-val-x">Zero Data Retention · {provider}</span><span className="zdr-val-m">Your {provider}</span></span>
            : "Spaces Hosted"} />
          <Row href="/space/export" label="Download everything" download />
          <details>
            <summary className="st-row">
              <span className="st-grow">Usage</span>
              <span className="st-val">{near ? "Near the limit" : "Within free limits"}</span>
              <span className="st-chev"><Chevron /></span>
            </summary>
            <p className="st-detail">{size(bytes)} of {size(QUOTAS.spaceBytes)} stored · {calls.toLocaleString("en-US")} of {RATE.accountPerDay.toLocaleString("en-US")} calls today</p>
          </details>
          <Row href="/space/settings/keys" label="Access keys" value="For developers" />
        </div>
      </section>

      <section aria-labelledby="st-help">
        <h2 id="st-help">Help</h2>
        <div className="st-card">
          <Row href="/docs" label="How Spaces works" />
          <Row href="/privacy" label="Privacy" />
          <a className="st-row" href="mailto:support@stardust.builders"><span className="st-grow">Send feedback</span><Chevron /></a>
        </div>
      </section>

      <div className="st-card">
        <SignOutButton className="st-row st-signout">Sign out</SignOutButton>
      </div>

      <div className="st-bottom"><DeleteAccountLink /></div>
    </div>
  );
}
