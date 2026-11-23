"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { M } from "@/components/Marks";
import { Icon } from "@/components/ui/Icon";
import { OPEN_SEARCH } from "@/components/shell/Shell";

export function SearchButton() {
  return <button type="button" className="round-btn" aria-label="Search" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}>
    <Icon name="search" size={18} />
  </button>;
}

/** The dark "Onboard your agent" pill: replaces the old step banner and Getting Started topic. Opens the agents step. */
export function OnboardPill({ label = "Onboard your agent", href = "/start?step=1", size }: { label?: string; href?: string; size?: "sm" }) {
  return <Link className={`onboard-pill${size ? ` onboard-pill-${size}` : ""}`} href={href}>
    <span className="onboard-stack" aria-hidden="true">
      <span className="s1"><M id="claude" size={13} /></span>
      <span className="s2"><M id="cube" size={13} /></span>
      <span className="s3"><M id="openai" size={13} /></span>
    </span>
    {label}
    <Icon name="arrowRight" size={15} />
  </Link>;
}

/** Mobile: the pill floats above the tabs until dismissed (remembered per account in this browser). */
export function FloatingOnboardPill({ account }: { account: string }) {
  const key = `spaces.onboard-pill.${account}`;
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(key) === "dismissed"); } catch { setHidden(false); } }, [key]);
  if (hidden) return null;
  return <div className="floating-pill">
    <OnboardPill size="sm" />
    <button type="button" className="floating-pill-x" aria-label="Dismiss" onClick={() => {
      setHidden(true);
      try { localStorage.setItem(key, "dismissed"); } catch { /* private mode: dismiss for this visit only */ }
    }}><Icon name="x" size={12} /></button>
  </div>;
}
