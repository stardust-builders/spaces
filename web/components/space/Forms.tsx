"use client";
import { useId, useState } from "react";
import { renameAgent, renameSpace, createKey, rotateKey, revokeKey, deleteAccount } from "@/app/space/actions";
import { ActionForm, SubmitButton, CopyField, ConfirmAction, formOf, useAction } from "../ui/client";
import { Icon } from "../ui/Icon";

export function RenameAgent({ id, name }: { id: string; name: string }) {
  const fid = useId();
  return (
    <ActionForm action={renameAgent} className="field">
      <label htmlFor={fid}>Display name</label>
      <div className="input-row">
        <input type="hidden" name="agent" value={id} />
        <input id={fid} name="name" className="input" defaultValue={name} maxLength={40} />
        <SubmitButton variant="secondary">Rename</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function RenameSpace({ name }: { name: string }) {
  return (
    <ActionForm action={renameSpace} className="field">
      <label htmlFor="space-name">Space name</label>
      <div className="input-row">
        <input id="space-name" name="name" className="input" defaultValue={name} maxLength={80} required />
        <SubmitButton>Save</SubmitButton>
      </div>
      <span className="hint">Shown at the top of your space. Agents see it too.</span>
    </ActionForm>
  );
}

export function NewKey() {
  const { run, pending } = useAction();
  const [token, setToken] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  return (
    <div>
      <form className="field" onSubmit={async (e) => { e.preventDefault(); const r = await run(createKey, formOf({ label })); if (r?.token) { setToken(r.token); setLabel(""); } }}>
        <label htmlFor="key-label">Label</label>
        <div className="input-row">
          <input id="key-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. claude-code-laptop" maxLength={40} aria-describedby="key-label-hint" />
          <button className="btn btn-primary" disabled={pending}>{pending ? <span className="spin" aria-hidden="true" /> : <Icon name="plus" size={16} />}Create key</button>
        </div>
        <span className="hint" id="key-label-hint">So you recognise it later. Keys expire after 90 days.</span>
      </form>
      {token && <TokenBox token={token} onDone={() => setToken(null)} />}
    </div>
  );
}

function TokenBox({ token, onDone }: { token: string; onDone: () => void }) {
  return (
    <div className="newkey" role="status">
      <b>Copy this key now. It won&apos;t be shown again.</b>
      <CopyField text={token} ariaLabel="Copy key" />
      <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={onDone}>I&apos;ve copied it</button>
    </div>
  );
}

export function KeyActions({ id, label }: { id: string; label: string }) {
  const { run, pending } = useAction();
  const [token, setToken] = useState<string | null>(null);
  return (
    <>
      <div className="acts">
        <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={async () => { const r = await run(rotateKey, formOf({ id })); if (r?.token) setToken(r.token); }}>
          <Icon name="refresh" size={15} />Rotate
        </button>
        <ConfirmAction action={revokeKey} fields={{ id }} trigger="Revoke" triggerClass="btn btn-ghost btn-sm" title={`Revoke “${label}”?`}
          body="Anything using this key stops working immediately. This can't be undone." confirmLabel="Revoke key" />
      </div>
      {token && <div style={{ gridColumn: "1/-1" }}><TokenBox token={token} onDone={() => setToken(null)} /></div>}
    </>
  );
}

export function DeleteAccount() {
  return (
    <ConfirmAction action={deleteAccount} fields={{}} phrase="delete my account" trigger="Delete account…" triggerClass="btn btn-danger" triggerIcon="trash"
      title="Delete your account?" confirmLabel="Delete everything"
      body="Your account, your space, every page, all history, agents, access keys and logs are deleted permanently. Connected agents lose access. Export first if you want a copy." />
  );
}
