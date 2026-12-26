"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState, useTransition,
  type ReactNode, type KeyboardEvent as RKeyboardEvent,
} from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "./Icon";
import type { Result } from "@/lib/result";

/* ---------------------------------------------------------------- toast */
type ToastT = { id: number; text: string; bad?: boolean };
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([]);
  const push = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-2), { id, text, bad }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), bad ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast${t.bad ? " bad" : ""}`}>
            <Icon name={t.bad ? "alert" : "check"} size={16} />
            <span>{t.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}><Icon name="x" size={14} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Reads ?msg= / ?err= once, shows it as a toast, then removes it from the URL (reload/share won't replay it). */
export function UrlToast() {
  const q = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const toast = useToast();
  useEffect(() => {
    const msg = q.get("msg"), err = q.get("err");
    if (!msg && !err) return;
    toast((err ?? msg)!, !!err);
    const rest = new URLSearchParams(q.toString());
    rest.delete("msg"); rest.delete("err");
    const s = rest.toString();
    router.replace(`${path}${s ? `?${s}` : ""}${location.hash}`, { scroll: false });
  }, [q, path, router, toast]);
  return null;
}

/** Run a server action and toast its result. Returns the result (or null on network failure). */
export function useAction() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = useCallback((action: (f: FormData) => Promise<Result>, f: FormData, opts: { quiet?: boolean } = {}) =>
    new Promise<Result | null>((resolve) => start(async () => {
      try {
        const r = await action(f);
        if (r && (!opts.quiet || !r.ok)) toast(r.message, !r.ok);
        resolve(r ?? null);
      } catch (e: any) {
        // redirect() inside an action surfaces as a thrown digest: let Next handle navigation.
        if (String(e?.digest ?? "").startsWith("NEXT_REDIRECT")) throw e;
        toast("Something went wrong. Try again.", true);
        resolve(null);
      }
    })), [toast]);
  return { run, pending };
}

export const formOf = (fields: Record<string, string | number | null | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) f.set(k, String(v));
  return f;
};

/* ---------------------------------------------------------------- forms */
export function SubmitButton({ children, variant = "primary", size, pendingText, icon, className, disabled }: { children: ReactNode; variant?: string; size?: "sm" | "lg"; pendingText?: string; icon?: string; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`btn btn-${variant}${size ? ` btn-${size}` : ""}${className ? ` ${className}` : ""}`} disabled={pending || disabled} aria-busy={pending}>
      {pending ? <span className="spin" aria-hidden="true" /> : icon ? <Icon name={icon} size={16} /> : null}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

/** <form> bound to a server action that returns a Result; shows a toast, keeps scroll position. */
export function ActionForm({ action, children, className, reset, ...rest }: { action: (f: FormData) => Promise<Result>; children: ReactNode; className?: string; reset?: boolean; "aria-label"?: string }) {
  const toast = useToast();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className={className} {...rest} action={async (f) => {
      const r = await action(f);
      if (r) toast(r.message, !r.ok);
      if (r?.ok && reset) ref.current?.reset();
    }}>
      {children}
    </form>
  );
}

/* ---------------------------------------------------------------- dialog / sheet */
/** Native <dialog>: modal (inert background = focus trap), Esc closes, focus returns to the opener. */
export function Dialog({ open, onClose, title, children, sheet, labelledBy, describedBy, initialFocus }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; sheet?: boolean; labelledBy?: string; describedBy?: string; initialFocus?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const tid = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
      const target = initialFocus ? d.querySelector<HTMLElement>(initialFocus) : null;
      target?.focus();
    } else if (!open && d.open) {
      d.close();
      (opener.current as HTMLElement | null)?.focus?.();
    }
  }, [open, initialFocus]);
  // Dialogs that are unmounted instead of closed still hand focus back to whatever opened them.
  useEffect(() => () => { const o = opener.current as HTMLElement | null; if (o?.isConnected) setTimeout(() => o.focus(), 0); }, []);
  return (
    <dialog ref={ref} className={`dlg${sheet ? " sheet" : ""}`} aria-labelledby={labelledBy ?? (title ? tid : undefined)} aria-describedby={describedBy}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dlg-panel">
        {sheet && <div className="grabber" aria-hidden="true" />}
        {title && <h2 id={tid}>{title}</h2>}
        {children}
      </div>
    </dialog>
  );
}

/** Button that asks for confirmation in a dialog, then runs the action. Optional typed confirmation phrase. */
export function ConfirmAction({ action, fields, trigger, title, body, confirmLabel, danger = true, phrase, triggerClass = "btn btn-secondary", triggerIcon, onDone }: {
  action: (f: FormData) => Promise<Result>; fields: Record<string, string | number>; trigger: ReactNode; title: string; body: ReactNode; confirmLabel: string;
  danger?: boolean; phrase?: string; triggerClass?: string; triggerIcon?: string; onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={triggerClass} onClick={() => setOpen(true)}>{triggerIcon && <Icon name={triggerIcon} size={16} />}{trigger}</button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} action={action} fields={fields} title={title} body={body} confirmLabel={confirmLabel} danger={danger} phrase={phrase} onDone={onDone} />
    </>
  );
}

export function ConfirmDialog({ open, onClose, action, fields, title, body, confirmLabel, danger = true, phrase, onDone }: {
  open: boolean; onClose: () => void; action: (f: FormData) => Promise<Result>; fields: Record<string, string | number>; title: string; body: ReactNode;
  confirmLabel: string; danger?: boolean; phrase?: string; onDone?: () => void;
}) {
  const { run, pending } = useAction();
  const [typed, setTyped] = useState("");
  const pid = useId();
  const ok = !phrase || typed.trim().toLowerCase() === phrase.toLowerCase();
  return (
    <Dialog open={open} onClose={() => { if (!pending) { setTyped(""); onClose(); } }} title={title} initialFocus={phrase ? "input" : "[data-cancel]"}>
      <div className="stack">
        <div className="mut" style={{ fontSize: 14 }}>{body}</div>
        {phrase && (
          <div className="field">
            <label htmlFor={pid}>Type <b>{phrase}</b> to confirm</label>
            <input id={pid} className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          </div>
        )}
      </div>
      <form className="dlg-actions" onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        const f = formOf({ ...fields, ...(phrase ? { confirm: typed } : {}) });
        const r = await run(action, f);
        if (r?.ok) { setTyped(""); onClose(); onDone?.(); }
      }}>
        <button type="button" className="btn btn-secondary" data-cancel onClick={() => { setTyped(""); onClose(); }} disabled={pending}>Cancel</button>
        <button type="submit" className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={!ok || pending} aria-busy={pending}>
          {pending && <span className="spin" aria-hidden="true" />}{confirmLabel}
        </button>
      </form>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- sign out */
/** Sign out with a real POST + full page load (never a <Link>: prefetch would sign out, soft nav would show stale UI). */
export function signOut(next?: "/activate") {
  const f = document.createElement("form");
  f.method = "post";
  f.action = "/auth/logout";
  if (next) {
    const i = document.createElement("input");
    i.type = "hidden"; i.name = "next"; i.value = next;
    f.appendChild(i);
  }
  document.body.appendChild(f);
  f.submit();
}

export function SignOutButton({ className = "btn btn-secondary", next, style, children = "Sign out" }: { className?: string; next?: string; style?: import("react").CSSProperties; children?: ReactNode }) {
  return (
    <form method="post" action="/auth/logout" style={{ display: "contents" }}>
      {next && <input type="hidden" name="next" value={next} />}
      <button type="submit" className={className} style={style}>{children}</button>
    </form>
  );
}

/* ---------------------------------------------------------------- menu */
export type MenuItem =
  | { label: string; icon?: string; href: string; danger?: boolean }
  | { label: string; icon?: string; onSelect: () => void; danger?: boolean }
  | { sep: true }
  | { heading: string };

/** "…" menu: button + popup list. Arrow keys move, Esc closes and returns focus, click outside closes. */
export function Menu({ items, label = "More actions", icon = "more", align = "right", up, trigger, triggerClass = "iconbtn" }: { items: MenuItem[]; label?: string; icon?: string; align?: "right" | "left"; up?: boolean; trigger?: ReactNode; triggerClass?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent | TouchEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("touchstart", off);
    root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("touchstart", off); };
  }, [open]);
  const onKey = (e: RKeyboardEvent) => {
    const els = [...(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div className="menu" ref={root} onKeyDown={onKey}>
      <button ref={btn} type="button" className={triggerClass} aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-label={trigger ? undefined : label} title={trigger ? undefined : label} onClick={() => setOpen((o) => !o)}>
        {trigger ?? <Icon name={icon} />}
      </button>
      {open && (
        <div className={`menu-list${up ? " up" : ""}${align === "left" ? " left" : ""}`} role="menu" id={id} aria-label={label}>
          {items.map((it, i) => {
            if ("sep" in it) return <div key={i} className="menu-sep" role="separator" />;
            if ("heading" in it) return <div key={i} className="menu-label">{it.heading}</div>;
            const c = `menu-item${it.danger ? " danger" : ""}`;
            const inner = <>{it.icon && <Icon name={it.icon} size={16} />}{it.label}</>;
            return "href" in it
              ? <Link key={i} role="menuitem" className={c} href={it.href} onClick={() => setOpen(false)}>{inner}</Link>
              : <button key={i} role="menuitem" type="button" className={c} onClick={() => { setOpen(false); btn.current?.focus(); it.onSelect(); }}>{inner}</button>;
          })}
        </div>
      )}
    </div>
  );
}

/** Overflow menu whose items run server actions, optionally behind a confirmation dialog. */
export type OverflowItem = { label: string; icon?: string; danger?: boolean; href?: string; action?: (f: FormData) => Promise<Result>; fields?: Record<string, string | number>;
  onSelect?: () => void; confirm?: { title: string; body: ReactNode; confirmLabel: string; phrase?: string } };
export function OverflowActions({ items, label = "More actions", align, up }: { items: (OverflowItem | "sep")[]; label?: string; align?: "left" | "right"; up?: boolean }) {
  const [dlg, setDlg] = useState<OverflowItem | null>(null);
  const { run } = useAction();
  const menu: MenuItem[] = items.map((it) => it === "sep" ? { sep: true as const } : it.href
    ? { label: it.label, icon: it.icon, href: it.href, danger: it.danger }
    : { label: it.label, icon: it.icon, danger: it.danger, onSelect: () => { if (it.confirm) setDlg(it); else if (it.action) void run(it.action, formOf(it.fields ?? {})); else it.onSelect?.(); } });
  return (
    <>
      <Menu items={menu} label={label} align={align} up={up} />
      {dlg?.confirm && dlg.action && (
        <ConfirmDialog open onClose={() => setDlg(null)} action={dlg.action} fields={dlg.fields ?? {}} title={dlg.confirm.title} body={dlg.confirm.body}
          confirmLabel={dlg.confirm.confirmLabel} danger={dlg.danger} phrase={dlg.confirm.phrase} />
      )}
    </>
  );
}

/* ---------------------------------------------------------------- tip */
/** A label with a secondary explanation one tap away (works on touch, unlike a title tooltip). */
export function TipLabel({ children, tip, about }: { children: ReactNode; tip: ReactNode; about: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", off);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", off); };
  }, [open]);
  return <div className="tip-row" ref={root}>
    {children}
    <button type="button" className="tip-btn" aria-label={about} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><Icon name="info" size={16} /></button>
    <span id={id} role="status">{open && <span className="tip-bubble">{tip}</span>}</span>
  </div>;
}

/* ---------------------------------------------------------------- copy */
export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", className = "btn btn-secondary btn-sm", icon = true, ariaLabel }: { text: string; label?: string; copiedLabel?: string; className?: string; icon?: boolean; ariaLabel?: string }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  return (
    <button type="button" className={className} aria-label={ariaLabel} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch { toast("Couldn't copy to your clipboard.", true); return; }
      setCopied(true); setTimeout(() => setCopied(false), 1600);
    }}>
      {icon && <Icon name={copied ? "check" : "copy"} size={15} />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}

export function CopyField({ text, label = "Copy", ariaLabel }: { text: string; label?: string; ariaLabel?: string }) {
  return <div className="copyfield"><code title={text}>{text}</code><CopyButton text={text} label={label} className="btn btn-secondary" ariaLabel={ariaLabel} /></div>;
}

/* ---------------------------------------------------------------- tabs (client, in-page) */
export function Tabs({ tabs, initial, label }: { tabs: { id: string; label: ReactNode; content: ReactNode }[]; initial?: string; label: string }) {
  const [cur, setCur] = useState(initial ?? tabs[0]?.id);
  const base = useId();
  const onKey = (e: RKeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const t = tabs[(n + tabs.length) % tabs.length];
    setCur(t.id);
    document.getElementById(`${base}-t-${t.id}`)?.focus();
  };
  return (
    <div>
      <div className="tabs" role="tablist" aria-label={label}>
        {tabs.map((t, i) => (
          <button key={t.id} id={`${base}-t-${t.id}`} role="tab" type="button" className="tab" aria-selected={cur === t.id} aria-controls={`${base}-p-${t.id}`}
            tabIndex={cur === t.id ? 0 : -1} onClick={() => setCur(t.id)} onKeyDown={(e) => onKey(e, i)}>{t.label}</button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`${base}-p-${t.id}`} role="tabpanel" aria-labelledby={`${base}-t-${t.id}`} hidden={cur !== t.id}>{t.content}</div>
      ))}
    </div>
  );
}
