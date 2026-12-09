"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../ui/Icon";

const TABS = [["/space/settings", "Space", "home"], ["/space/settings/keys", "Access keys", "key"], ["/space/settings/export", "Export", "download"], ["/space/settings/account", "Account", "profile"]];
export function SettingsTabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Settings sections">
      {TABS.map(([href, label, icon]) => <Link key={href} href={href} className="tab" aria-current={path === href ? "page" : undefined}><Icon name={icon} size={16} />{label}</Link>)}
    </nav>
  );
}
