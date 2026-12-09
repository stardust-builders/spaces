// Display helpers: turn agent-maintained Markdown into something a person wants to read.
import { LOG_LINE } from "../../src/manage";

const INSTRUCTION = /^\s*_?(started .* during onboarding|agents?:\s).*_?\s*$/i;
const PLACEHOLDER = /^\s*[-*]\s*\((nothing yet|none yet|tbd|todo)\)\s*$/i;

/** Drop the leading H1, agent-instruction lines, placeholder bullets and headings with nothing under them. */
export function cleanMarkdown(body: string, opts: { keepH1?: boolean; dropLog?: boolean } = {}): string {
  let lines = (body ?? "").replace(/\r\n/g, "\n").split("\n");
  if (!opts.keepH1) {
    const i = lines.findIndex((l) => l.trim());
    if (i >= 0 && /^# /.test(lines[i])) lines.splice(i, 1);
  }
  lines = lines.filter((l) => !INSTRUCTION.test(l.replace(/^_|_$/g, "")) && !PLACEHOLDER.test(l) && !(opts.dropLog && LOG_LINE.test(l)));
  // Remove empty sections: a heading followed (ignoring blanks) by another heading of the same or higher level, or the end.
  const level = (l: string) => (l.match(/^(#{1,6}) /)?.[1].length ?? 0);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = level(lines[i]);
    if (h) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j >= lines.length || (level(lines[j]) && level(lines[j]) <= h)) { i = j - 1; continue; }
    }
    out.push(lines[i]);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** True when a page has nothing a person would read: only its title, agent instructions, placeholders or empty headings. */
export const isBlankPage = (body: string) => !cleanMarkdown(body, { dropLog: true });

const stripMd = (s: string) => s.replace(/^\s*([-*+]|\d+\.)\s+/, "").replace(/[*_`#>]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();

/** First meaningful line of a cleaned document (for card summaries). */
export function firstLine(body: string): string {
  for (const l of cleanMarkdown((body ?? "").replace(/^---\n[\s\S]*?\n---\n?/, ""), { dropLog: true }).split("\n")) {
    if (!l.trim() || /^#{1,6} /.test(l) || /^\|/.test(l) || /^---/.test(l)) continue;
    const s = stripMd(l);
    if (s) return s;
  }
  return "";
}

/** Docs whose title is a slug ("weekly-review") read better with their Markdown H1 ("Weekly review"). */
export function displayTitle(title: string, body?: string): string {
  const h1 = (body ?? "").replace(/^---\n[\s\S]*?\n---\n?/, "").match(/^# (.+)$/m)?.[1]?.trim();
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(title) || /^[a-z0-9]+$/.test(title)) return h1 || (title.charAt(0).toUpperCase() + title.slice(1).replace(/-/g, " "));
  return title;
}

export interface ProfileFact { text: string; stance?: "proposed" | "confirmed"; line?: string; kind?: string; date?: string }
export interface ProfileSection { heading: string; facts: ProfileFact[] }

// Onboarding bookkeeping lines that aren't facts about the person.
const JUNK = /^(name|uses this space for|agents|ongoing topics):/i;

/** Profile -> sections of readable facts. Log-style lines become facts with a stance. */
export function parseProfile(body: string): { sections: ProfileSection[]; summary: string; name: string | null } {
  const sections: ProfileSection[] = [];
  let cur: ProfileSection | null = null;
  let summary = "", name: string | null = null;
  for (const raw of (body ?? "").split("\n")) {
    const l = raw.trimEnd();
    if (/^# /.test(l)) continue;
    const h = l.match(/^#{2,6} (.+)$/);
    if (h) { cur = { heading: h[1].trim(), facts: [] }; sections.push(cur); continue; }
    const m = l.match(LOG_LINE);
    if (m) { (cur ??= pushSec(sections, "Notes")).facts.push({ text: m[4], stance: m[2] as any, kind: m[3], date: m[1], line: l }); continue; }
    const b = l.match(/^\s*[-*+]\s+(.+)$/);
    const text = b ? b[1].trim() : l.trim();
    if (!text || PLACEHOLDER.test(l) || INSTRUCTION.test(text)) continue;
    const about = text.match(/^about:\s*(.+)$/i);
    if (about) { summary = about[1]; }
    const nm = text.match(/^name:\s*(.+)$/i);
    if (nm) name = nm[1];
    if (JUNK.test(text)) continue;
    (cur ??= pushSec(sections, "About")).facts.push({ text: about ? about[1] : stripMd(text) });
  }
  const nonEmpty = sections.filter((s) => s.facts.length);
  if (!summary) summary = nonEmpty.find((s) => s.heading !== "Remembered")?.facts[0]?.text ?? "";
  return { sections: nonEmpty, summary, name };
}
function pushSec(arr: ProfileSection[], heading: string) { const s = { heading, facts: [] as ProfileFact[] }; arr.push(s); return s; }

export const KIND_LABEL: Record<string, string> = { decision: "Decision", preference: "Preference", fact: "Fact", result: "Result", note: "Note" };
