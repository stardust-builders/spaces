"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { CopyButton } from "./Copy";

export function Flash() {
  const q = useSearchParams();
  const msg = q.get("msg"), err = q.get("err");
  const [show, setShow] = useState(true);
  useEffect(() => { setShow(true); const t = setTimeout(() => setShow(false), 4000); return () => clearTimeout(t); }, [msg, err]);
  if (!show || (!msg && !err)) return null;
  return <div className={`flash${err ? " bad" : ""}`} role="status">{err ?? msg}</div>;
}

export function NavLink({ href, children, count }: { href: string; children: ReactNode; count?: number }) {
  const path = usePathname();
  const on = href === "/space" ? path === "/space" : path.startsWith(href);
  return <Link href={href} className={on ? "on" : ""}>{children}{count ? <em>{count}</em> : null}</Link>;
}

/** Submit button that asks first (for permanent or destructive actions). */
export function Danger({ children, question, className = "lnk bad" }: { children: ReactNode; question: string; className?: string }) {
  return <button type="submit" className={className} onClick={(e) => { if (!confirm(question)) e.preventDefault(); }}>{children}</button>;
}

type KeyState = { token?: string; error?: string };
export function KeyForm({ action, id, label }: { action: (p: KeyState, f: FormData) => Promise<KeyState>; id?: string; label: string }) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="keyform">
      {id ? <input type="hidden" name="id" value={id} /> : <input name="label" className="field sm" placeholder="Label, e.g. claude-code-mac" maxLength={40} />}
      <button className={id ? "lnk" : "obtn"} disabled={pending}>{pending ? "…" : label}</button>
      {state.error && <span className="err">{state.error}</span>}
      {state.token && (
        <div className="newkey">
          <b>Copy this key now. It won&apos;t be shown again.</b>
          <div className="url"><code>{state.token}</code><CopyButton className="ocopy" text={state.token} label="Copy" /></div>
        </div>
      )}
    </form>
  );
}
