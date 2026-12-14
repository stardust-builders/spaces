"use client";

import Link from "next/link";
import { PillStack } from "@/components/Brand";
import { OPEN_SEARCH } from "@/components/shell/Shell";
import { Icon } from "@/components/ui/Icon";

export function SearchButton() {
  return <button type="button" className="round-btn" aria-label="Search" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}>
    <Icon name="search" size={19} />
  </button>;
}

/** "Connect your agent": opens the connect screen. (It used to copy a setup prompt, but chat apps can't add Spaces
 *  from a conversation; connecting happens in each app's settings, see ConnectChecklist.) */
export function OnboardPill({ label = "Connect your agent", size = "md", href = "/connect" }: {
  label?: string; size?: "sm" | "md" | "lg"; href?: string;
}) {
  return <Link className={`dark-pill dark-pill-${size} onboard-pill`} href={href}>
    <PillStack size={size === "lg" ? 30 : size === "md" ? 28 : 26} />
    <span className="pill-label">{label}</span>
    <Icon name="chevronRight" size={size === "sm" ? 15 : 16} />
  </Link>;
}
