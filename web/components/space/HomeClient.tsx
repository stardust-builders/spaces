"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyGlyph, PillStack } from "@/components/Brand";
import { OPEN_SEARCH } from "@/components/shell/Shell";

/** The mockup's round search button: a plain ring. */
export function SearchButton() {
  return <button type="button" className="round-btn" aria-label="Search" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}>
    <span className="search-ring" aria-hidden="true" />
  </button>;
}

/** The dark "Onboard your agent" pill: replaces the old step banner and Getting Started topic. Opens onboarding. */
export function OnboardPill({ label = "Onboard your agent", href = "/start?step=1", size = "md" }: { label?: string; href?: string; size?: "sm" | "md" | "lg" }) {
  return <Link className={`dark-pill dark-pill-${size} onboard-pill`} href={href}>
    <PillStack size={size === "lg" ? 30 : size === "md" ? 28 : 26} />
    <span className="pill-label">{label}</span>
    <CopyGlyph size={size === "sm" ? 15 : 16} />
  </Link>;
}

/** Mobile: the pill floats above the tabs until dismissed (remembered per account in this browser). */
export function FloatingOnboardPill({ account }: { account: string }) {
  const key = `spaces.onboard-pill.${account}`;
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(key) === "dismissed"); } catch { setHidden(false); } }, [key]);
  if (hidden) return null;
  return <div className="floating-pill">
    <OnboardPill />
    <button type="button" className="floating-pill-x" aria-label="Dismiss" onClick={() => {
      setHidden(true);
      try { localStorage.setItem(key, "dismissed"); } catch { /* private mode: dismiss for this visit only */ }
    }}>×</button>
  </div>;
}
