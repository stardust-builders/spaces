import Link from "next/link";
import { legalDoc } from "@/lib/legal";
import { renderMarkdown } from "@/lib/markdown";
import { Icon } from "./ui/Icon";

const slug = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Legal doc with a collapsible table of contents (long on phones) and a way back into the app. */
export function LegalPage({ name }: { name: "privacy" | "terms" }) {
  const toc: { id: string; text: string }[] = [];
  const html = renderMarkdown(legalDoc(name)).replace(/<h2>(.*?)<\/h2>/g, (_, t: string) => {
    const id = slug(t);
    toc.push({ id, text: t.replace(/<[^>]+>/g, "") });
    return `<h2 id="${id}">${t}</h2>`;
  });
  return (
    <div className="legal">
      <header className="legal-nav">
        <Link className="logo" href="/"><i />Spaces</Link>
        <nav aria-label="Legal">
          <Link className="btn btn-ghost btn-sm" href="/privacy" aria-current={name === "privacy" ? "page" : undefined}>Privacy</Link>
          <Link className="btn btn-ghost btn-sm" href="/terms" aria-current={name === "terms" ? "page" : undefined}>Terms</Link>
          <Link className="btn btn-secondary btn-sm" href="/space">Your space</Link>
        </nav>
      </header>
      <main id="main">
        {toc.length > 2 && (
          <details className="toc">
            <summary><Icon name="chevronRight" size={14} />On this page</summary>
            <ol>{toc.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.text}</a></li>)}</ol>
          </details>
        )}
        <article className="md" dangerouslySetInnerHTML={{ __html: html }} />
      </main>
    </div>
  );
}
