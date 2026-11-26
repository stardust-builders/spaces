"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminTabs({ waiting }: { waiting: number }) {
  const path = usePathname();
  const tabs = [
    { href: "/admin", label: "Health" },
    { href: "/admin/invites", label: "Invites" },
    { href: "/admin/librarian", label: "Librarian" },
    { href: "/admin/waitlist", label: "Waitlist (" + waiting + ")" },
  ];
  return (
    <nav className="tabs admin-tabs" aria-label="Admin">
      {tabs.map(({ href, label }) => <Link key={href} className="tab" href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}
