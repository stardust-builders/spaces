"use client";
import { useState } from "react";
import { deleteAccount } from "@/app/space/actions";
import { ConfirmAction } from "../ui/client";
import { RenameSpace } from "./Forms";

export function Chevron() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b5ad9f" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
}

/** "Space name" row that opens the rename form inline. */
export function SpaceNameRow({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="st-row st-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="st-grow">Space name</span><span className="st-val">{name}</span>
        <span className={open ? "st-chev st-open" : "st-chev"}><Chevron /></span>
      </button>
      {open && <div className="st-edit"><RenameSpace name={name} /></div>}
    </>
  );
}

export function DeleteAccountLink() {
  return (
    <ConfirmAction action={deleteAccount} fields={{}} phrase="delete my account" trigger="Delete account and all notes" triggerClass="st-delete"
      title="Delete your account?" confirmLabel="Delete everything"
      body="Your account, your space, every page, all history, agents, access keys and logs are deleted permanently. Connected agents lose access. Export first if you want a copy." />
  );
}
