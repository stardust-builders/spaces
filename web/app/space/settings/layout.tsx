import type { ReactNode } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { SettingsTabs } from "@/components/space/SettingsTabs";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="page narrow" style={{ padding: 0 }}>
      <PageHeader title="Settings" />
      <SettingsTabs />
      {children}
      <nav className="legal-links" aria-label="Legal"><Link href="/privacy">Privacy policy</Link><Link href="/terms">Terms of service</Link><a href="/auth/logout">Sign out</a></nav>
    </div>
  );
}
