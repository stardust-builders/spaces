"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { ConnectApp } from "../../../src/connect-apps";
import { BrandLogo, isBrandApp } from "@/components/Brand";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";

const MARKS: Partial<Record<ConnectApp, string>> = { instinct: "plug", other: "plug" };

/** An app's logo in the connect screens: its brand logo, or a plug for apps without one. */
export function AppMark({ app, size = 18 }: { app: ConnectApp; size?: number }) {
  return <span className={`wizard-app-icon wizard-app-${app}`} aria-hidden="true">
    {isBrandApp(app) ? <BrandLogo app={app} size={size} /> : <M id={MARKS[app] ?? "plug"} size={size} />}
  </span>;
}

/** The pieces every app's setup panel is built from, so each app reads the same way: numbered steps with one primary
 *  action, then an "Optional" group, then one "Need help?" disclosure. */

export function Step({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return <li><b className="manual-step-title">{title}</b>{children}</li>;
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="manual-steps">{children}</ol>;
}

/** The one step an app's panel shows at a time (connect, fill, make it automatic): a white card with a title, a line
 *  and its buttons. `badge` marks the step that matters most. */
export function SetupCard({ title, badge, children }: { title?: string; badge?: string; children: ReactNode }) {
  return <section className="setup-card">
    {title ? <h3>{title}{badge && <span className="setup-badge">{badge}</span>}</h3> : badge && <span className="setup-badge">{badge}</span>}
    {children}
  </section>;
}

export function NeedHelp({ children }: { children: ReactNode }) {
  return <details className="listed-detail connect-help">
    <summary>Need help?<Icon name="chevronDown" size={14} /></summary>
    <div className="listed-step">{children}</div>
  </details>;
}

/** An external link styled as a button. Custom schemes (grokbot://) open in place: a new tab would stay blank. */
export function OpenLink({ href, children, primary = false, onClick }: {
  href: string; children: string; primary?: boolean; onClick?: () => void;
}) {
  const web = href.startsWith("https:");
  return <a className={`btn ${primary ? "btn-primary" : "btn-secondary"}`} href={href}
    target={web ? "_blank" : undefined} rel={web ? "noopener noreferrer" : undefined} onClick={onClick}>
    {children}<Icon name="external" size={14} />
  </a>;
}

/** True on phones and tablets, where app links should be ones that open the installed app. False during the first render. */
export function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    setPhone(/iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
  }, []);
  return phone;
}
