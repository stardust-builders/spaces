"use client";

import Link from "next/link";
import { CopyGlyph, PillStack } from "@/components/Brand";
import { SETUP_PROMPT } from "@/lib/config";
import { useState } from "react";
import { useToast } from "@/components/ui/client";
import { OPEN_SEARCH } from "@/components/shell/Shell";
import { Icon } from "@/components/ui/Icon";
import { Menu, signOut } from "@/components/ui/client";

export function SearchButton() {
  return <button type="button" className="round-btn" aria-label="Search" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}>
    <Icon name="search" size={19} />
  </button>;
}

/** Phone Home: the avatar opens everything that isn't a topic (there's no tab bar). */
export function AccountMenu({ initial, hasSkills }: { initial: string; hasSkills: boolean }) {
  return <Menu label="Account" triggerClass="round-btn round-btn-me" trigger={initial} items={[
    { label: "Agents", icon: "agents", href: "/space/agents" },
    { label: "Recent activity", icon: "activity", href: "/space/activity" },
    ...(hasSkills ? [{ label: "Skills", icon: "skills", href: "/space/skills" }] : []),
    { label: "Settings", icon: "settings", href: "/space/settings" },
    { label: "Help", icon: "info", href: "/docs" },
    { sep: true as const },
    { label: "Sign out", icon: "logout", onSelect: () => signOut() },
  ]} />;
}

/** "Connect your agent": with `href`, opens the connect flow; without, copies the one setup prompt that works in any app. */
export function OnboardPill({ label = "Connect your agent", copiedLabel = "Copied. Paste it into your agent", size = "md", href }: {
  label?: string; copiedLabel?: string; size?: "sm" | "md" | "lg"; href?: string;
}) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  if (href) return <Link className={`dark-pill dark-pill-${size} onboard-pill`} href={href}>
    <PillStack size={size === "lg" ? 30 : size === "md" ? 28 : 26} />
    <span className="pill-label">{label}</span>
    <Icon name="chevronRight" size={size === "sm" ? 15 : 16} />
  </Link>;
  return <button type="button" className={`dark-pill dark-pill-${size} onboard-pill`} onClick={async () => {
    try { await navigator.clipboard.writeText(SETUP_PROMPT); } catch { toast("Couldn't copy to your clipboard.", true); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  }}>
    <PillStack size={size === "lg" ? 30 : size === "md" ? 28 : 26} />
    <span className="pill-label" aria-live="polite">{copied ? copiedLabel : label}</span>
    {copied ? <Icon name="check" size={size === "sm" ? 15 : 16} /> : <CopyGlyph size={size === "sm" ? 15 : 16} />}
  </button>;
}
