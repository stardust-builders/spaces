// Server-safe UI primitives. Client ones live in ./client.tsx.
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ago } from "@/lib/format";
import type { AgentKind } from "@/lib/agents";
import { AgentIcon } from "./AgentIcon";
import { Icon } from "./Icon";

export { Icon } from "./Icon";
export { AgentIcon, Avatar } from "./AgentIcon";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "confirm";
type Size = "sm" | "md" | "lg";
const cls = (v: Variant = "secondary", s: Size = "md", block?: boolean, extra?: string) =>
  ["btn", `btn-${v}`, s !== "md" && `btn-${s}`, block && "btn-block", extra].filter(Boolean).join(" ");

export function Button({ variant, size, block, icon, className, children, ...p }: ComponentProps<"button"> & { variant?: Variant; size?: Size; block?: boolean; icon?: string }) {
  return <button className={cls(variant, size, block, className)} {...p}>{icon && <Icon name={icon} size={16} />}{children}</button>;
}

export function ButtonLink({ variant, size, block, icon, iconRight, className, children, ...p }: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; block?: boolean; icon?: string; iconRight?: string }) {
  return <Link className={cls(variant, size, block, className)} {...p}>{icon && <Icon name={icon} size={16} />}{children}{iconRight && <Icon name={iconRight} size={16} />}</Link>;
}

export function IconButtonLink({ icon, label, ...p }: ComponentProps<typeof Link> & { icon: string; label: string }) {
  return <Link className="iconbtn" aria-label={label} title={label} {...p}><Icon name={icon} /></Link>;
}

export function Card({ children, className, as: As = "section", ...p }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" | "li" } & Record<string, unknown>) {
  return <As className={`card${className ? ` ${className}` : ""}`} {...p}>{children}</As>;
}

export function CardHeader({ title, children, icon, level = 2 }: { title: ReactNode; children?: ReactNode; icon?: ReactNode; level?: 2 | 3 }) {
  const H = level === 2 ? "h2" : "h3";
  return <div className="card-h">{icon}<H>{title}</H>{children}</div>;
}

type Tone = "proposed" | "confirmed" | "danger" | "quiet" | "acc" | "default";
export function Badge({ tone = "default", icon, children, title }: { tone?: Tone; icon?: string; children: ReactNode; title?: string }) {
  return <span className={`badge${tone !== "default" ? ` badge-${tone}` : ""}`} title={title}>{icon && <Icon name={icon} size={12} strokeWidth={2.2} />}{children}</span>;
}

/** Stance as a chip that doesn't rely on colour alone (icon + words). */
export function StanceBadge({ stance }: { stance: string }) {
  return stance === "proposed"
    ? <Badge tone="proposed" icon="clock">Needs review</Badge>
    : <Badge tone="confirmed" icon="check">Confirmed</Badge>;
}

export function PageHeader({ title, description, crumbs, actions, children }: { title: ReactNode; description?: ReactNode; crumbs?: { href: string; label: string }[]; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="ph">
      <div className="ph-main">
        {crumbs?.length ? (
          <nav className="ph-crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={c.href} className="row" style={{ gap: 6 }}>
                {i === 0 && <Icon name="chevronLeft" size={14} />}
                <Link href={c.href}>{c.label}</Link>
                {i < crumbs.length - 1 && <span aria-hidden="true">/</span>}
              </span>
            ))}
          </nav>
        ) : null}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </div>
      {actions && <div className="ph-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, children, action, small }: { title: ReactNode; children?: ReactNode; action?: ReactNode; small?: boolean }) {
  return (
    <div className={`empty${small ? " empty-sm" : ""}`}>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ w, h, className = "sk-line", style }: { w?: number | string; h?: number; className?: string; style?: React.CSSProperties }) {
  return <div className={`sk ${className}`} style={{ width: w, height: h, ...style }} aria-hidden="true" />;
}

/** Loading state for every page in the space: its title, then its first card. */
export function PageSkeleton() {
  return <div className="simple-page" aria-busy="true" aria-label="Loading">
    <Skeleton className="sk-title" />
    <Skeleton className="sk-card" h={320} />
  </div>;
}

export function Field({ label, htmlFor, hint, children, error }: { label: ReactNode; htmlFor: string; hint?: ReactNode; children: ReactNode; error?: string }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <span className="hint" id={`${htmlFor}-hint`}>{hint}</span>}
      {error && <span className="err-text" role="alert">{error}</span>}
    </div>
  );
}

/** The cue that a whole row opens something. */
export function Chevron() {
  return <Icon name="chevronRight" size={16} strokeWidth={2} className="chev" />;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link className="back-link" href={href}><Icon name="chevronLeft" size={18} strokeWidth={2} /><span>{children}</span></Link>;
}

/** Which app saved something, and when. The logo stands in for the name; apps without a logo are named. */
export function SavedBy({ who, at }: { who: { kind: AgentKind; name: string }; at?: string | null }) {
  const named = !at || who.kind === "generic";
  return <span className="saved-by">
    <AgentIcon kind={who.kind} px={14} bare />
    <span className={named ? undefined : "sr"}>{who.name}</span>
    {at && <time dateTime={at}>{ago(at)}</time>}
  </span>;
}

/** Long lists open with their first rows; the rest open in place. */
export function ShowMore({ children, open }: { children: ReactNode; open?: boolean }) {
  return <details className="show-more" open={open || undefined}><summary>Show more</summary>{children}</details>;
}

export function Hidden({ fields }: { fields: Record<string, string | number | undefined | null> }) {
  return <>{Object.entries(fields).map(([k, v]) => v === undefined || v === null ? null : <input key={k} type="hidden" name={k} value={String(v)} />)}</>;
}
