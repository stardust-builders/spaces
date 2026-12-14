"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/ui";
import "../settings.css";

/** The main Settings page draws its own header (.settings-page); sub-pages (keys, export, account) get the shared one. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === "/space/settings") return <>{children}</>;
  return (
    <div className="simple-page">
      <PageHeader title="Settings" />
      {children}
    </div>
  );
}
