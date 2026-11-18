import Link from "next/link";
import { legalDoc } from "@/lib/legal";
import { renderMarkdown } from "@/lib/markdown";

export const dynamic = "force-static";
export const metadata = { title: "Terms of Service · Spaces" };

export default function Page() {
  return (
    <div className="legal">
      <nav><Link className="logo serif" href="/"><i />Spaces</Link><span><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link></span></nav>
      <article className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(legalDoc("terms")) }} />
    </div>
  );
}
