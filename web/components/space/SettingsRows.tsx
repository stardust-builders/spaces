"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { deleteAccount } from "@/app/space/actions";
import { ConfirmAction } from "../ui/client";
import { Chevron, Icon } from "../ui";
import { RenameSpace } from "./Forms";

/** A settings row that opens a page, or downloads a file. */
export function Row({ href, label, value, download }: { href: string; label: string; value?: ReactNode; download?: boolean }) {
  const text = <><span className="st-grow">{label}</span>{value && <span className="st-val">{value}</span>}</>;
  return download
    ? <a className="st-row" href={href} download>{text}<Icon name="download" size={18} className="chev" /></a>
    : <Link className="st-row" href={href}>{text}<Chevron /></Link>;
}

/** "Space name" row that opens the rename form inline. */
export function SpaceNameRow({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="st-row" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="st-grow">Space name</span><span className="st-val">{name}</span>
        <span className={open ? "st-chev st-open" : "st-chev"}><Chevron /></span>
      </button>
      {open && <div className="st-edit"><RenameSpace name={name} /></div>}
    </>
  );
}

export function DeleteAccountRow() {
  return (
    <ConfirmAction action={deleteAccount} fields={{}} phrase="delete my account" trigger="Delete account" triggerClass="st-row st-delete"
      title="Delete your account?" confirmLabel="Delete everything"
      body="Your account, your space, every page, all history, apps, access keys and logs are deleted permanently. Connected apps lose access." />
  );
}
