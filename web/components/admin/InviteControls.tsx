"use client";

import { useActionState, useState, useTransition } from "react";
import { ActionForm, CopyButton, SubmitButton, useToast } from "@/components/ui/client";
import { createInvites, createWaitlistInvite, dismissWaitlist, revokeInvite } from "@/app/admin/invites/actions";
import type { ShareableInvite } from "@/lib/admin-invite-state";

function InviteShare({ invite }: { invite: ShareableInvite }) {
  return (
    <section className="card admin-invite-share" aria-label={"Invite " + invite.code}>
      <strong className="mono">{invite.code}</strong>
      <code>{invite.link}</code>
      <div className="invite-next">
        <CopyButton text={invite.link} label="Copy link" ariaLabel={"Copy link for " + invite.code} />
        <CopyButton text={invite.message} label="Copy message" ariaLabel={"Copy message for " + invite.code} />
      </div>
    </section>
  );
}

export function NewInvite({ note = "" }: { note?: string }) {
  const [state, action] = useActionState(createInvites, { invites: [] });
  return (
    <div className="admin-invite-create">
      <form className="card admin-invite-form" action={action} id="new-invite">
        <h2>New invite</h2>
        <div className="field">
          <label htmlFor="invite-note">Who is it for? <span className="mut">(optional, admin only)</span></label>
          <input className="input" id="invite-note" name="note" maxLength={200} defaultValue={note} />
        </div>
        <div className="admin-invite-options">
          <div className="field">
            <label htmlFor="invite-expiry">Expires</label>
            <select className="select" id="invite-expiry" name="expires" defaultValue="30">
              <option value="never">Never</option>
              <option value="14">14 days</option>
              <option value="30">30 days</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="invite-count">How many codes</label>
            <select className="select" id="invite-count" name="count" defaultValue="1">
              <option value="1">1</option>
              <option value="5">5</option>
              <option value="10">10</option>
            </select>
          </div>
        </div>
        <SubmitButton pendingText="Creating…">Create invite</SubmitButton>
      </form>
      <p className="sm" role="status">{state.error || (state.invites.length ? state.invites.length === 1 ? "Invite created" : state.invites.length + " invites created" : "")}</p>
      {state.invites.map((invite) => <InviteShare key={invite.code} invite={invite} />)}
    </div>
  );
}

export function InviteRowActions({ code, link }: { code: string; link: string }) {
  return (
    <div className="admin-row-actions">
      <CopyButton className="btn btn-ghost" icon={false} text={link} label="Copy link" ariaLabel={"Copy link for " + code} />
      <ActionForm action={revokeInvite}>
        <input type="hidden" name="code" value={code} />
        <SubmitButton variant="ghost">Revoke</SubmitButton>
      </ActionForm>
    </div>
  );
}

export function WaitlistActions({ sub, hasEmail }: { sub: string; hasEmail: boolean }) {
  const [invite, setInvite] = useState<ShareableInvite>();
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <div>
      <div className="admin-row-actions">
        {hasEmail && !invite && <button className="btn btn-ghost" disabled={pending} type="button" onClick={() => start(async () => {
          const result = await createWaitlistInvite(sub).catch(() => ({ invites: [], error: "Couldn't create an invite. Try again." }));
          if (result.error) { toast(result.error, true); return; }
          const [created] = result.invites;
          setInvite(created);
          try {
            await navigator.clipboard.writeText(created.message);
            toast("Invite created and message copied.");
          } catch {
            toast("Invite created. Use Copy message to copy it.");
          }
        })}>{pending ? "Creating…" : "Create code & copy message"}</button>}
        <ActionForm action={dismissWaitlist}>
          <input type="hidden" name="sub" value={sub} />
          <SubmitButton variant="ghost">Dismiss</SubmitButton>
        </ActionForm>
      </div>
      {invite && <InviteShare invite={invite} />}
    </div>
  );
}
