"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** The pieces every app's setup panel is built from, so each app reads the same way: numbered steps with one primary
 *  action, then an "Optional" group, then one "Need help?" disclosure. */

export function Step({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return <li><b className="manual-step-title">{title}</b>{children}</li>;
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="manual-steps">{children}</ol>;
}

/** The extra steps after connecting (custom instruction, import). Closed by default so the panel shows only what's
 *  needed to connect. */
export function OptionalSteps({ children }: { children: ReactNode }) {
  return <details className="connect-optional">
    <summary>Optional<Icon name="chevronDown" size={14} /></summary>
    <ol className="manual-steps">{children}</ol>
  </details>;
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
