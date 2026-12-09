import { Marked } from "marked";

/** Markdown -> safe HTML: raw HTML is escaped, links limited to http(s)/mailto. Agent-written content is untrusted. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const md = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html({ text }) { return esc(text); },
    link({ href, title, tokens }) {
      const ok = /^(https?:|mailto:)/i.test(href ?? "");
      const inner = this.parser.parseInline(tokens);
      return ok ? `<a href="${esc(href)}" rel="noopener noreferrer nofollow" target="_blank"${title ? ` title="${esc(title)}"` : ""}>${inner}</a>` : inner;
    },
    image({ text }) { return esc(text ?? ""); },
  },
});

export function renderMarkdown(src: string): string {
  return (md.parse(src ?? "", { async: false }) as string)
    .replace(/<table>/g, '<div class="tablewrap" tabindex="0"><table>').replace(/<\/table>/g, "</table></div>");
}

/** Drop a leading frontmatter block (skills) for display. */
export const stripFrontmatter = (s: string) => s.replace(/^---\n[\s\S]*?\n---\n?/, "");
