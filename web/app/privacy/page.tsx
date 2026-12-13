import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-static";
export const metadata = { title: "Privacy Policy · Spaces", alternates: { canonical: "/privacy" } };

export default function Page() {
  return <LegalPage name="privacy" />;
}
