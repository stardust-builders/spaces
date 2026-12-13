import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-static";
export const metadata = { title: "Terms of Service · Spaces", alternates: { canonical: "/terms" } };

export default function Page() {
  return <LegalPage name="terms" />;
}
