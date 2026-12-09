import "server-only";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

// Legal docs live in /legal at the repo root (one source of truth, edited as Markdown).
// Read at build time: the pages are statically generated.
export function legalDoc(name: "privacy" | "terms"): string {
  for (const dir of [path.join(process.cwd(), "..", "legal"), path.join(process.cwd(), "legal")]) {
    const f = path.join(dir, `${name}.md`);
    if (existsSync(f)) return readFileSync(f, "utf8");
  }
  return `# ${name === "privacy" ? "Privacy Policy" : "Terms of Service"}\n\nComing soon.`;
}
