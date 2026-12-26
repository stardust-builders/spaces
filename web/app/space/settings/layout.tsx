"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/ui";
import "../settings.css";

const TITLES: Record<string, string> = { keys: "Access keys", export: "Download everything", account: "Delete account" };

/** The main Settings page draws its own header (.settings-page); sub-pages get the shared one, named for what they do. */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === "/space/settings") return <>{children}</>;
  return (
    <div className="simple-page">
      <PageHeader title={TITLES[path.split("/")[3] ?? ""] ?? "Settings"} />
      {children}
    </div>
  );
}
