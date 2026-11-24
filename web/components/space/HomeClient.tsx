"use client";

import Link from "next/link";
import { PillStack } from "@/components/Brand";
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

/** The dark "Connect an agent" pill. Goes to the connect list on Agents, never back into onboarding. */
export function OnboardPill({ label = "Connect an agent", href = "/space/agents#connect", size = "md" }: { label?: string; href?: string; size?: "sm" | "md" | "lg" }) {
  return <Link className={`dark-pill dark-pill-${size} onboard-pill`} href={href}>
    <PillStack size={size === "lg" ? 30 : size === "md" ? 28 : 26} />
    <span className="pill-label">{label}</span>
    <Icon name="arrowRight" size={size === "sm" ? 15 : 16} />
  </Link>;
}
