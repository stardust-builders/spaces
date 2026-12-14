import "server-only";
import type { Db } from "../../src/db";
import { noteId } from "../../src/entry-history";
import { parseLog } from "../../src/manage";
import { entryWording } from "../../src/retrieval";
import { agentDirectory, entryAuthors } from "./data";
import type { AgentKind } from "./agents";
import { noteHref } from "./note-links";

export interface ProfileField { label: string; value: string }
export interface ProfileFact { id: string; href: string; text: string; who: string; kind: AgentKind; at: string }
export interface ProfileView { docId: string | null; href: string | null; firstName: string | null; fields: ProfileField[]; work: ProfileFact[]; know: ProfileFact[] }

const LABELS: Record<string, string> = { name: "Name", about: "About", "uses this space for": "Uses Spaces for" };

function aboutFields(body: string): ProfileField[] {
  const m = body.match(/^##\s+About\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
  const out: ProfileField[] = [];
  for (const line of (m?.[1] ?? "").split("\n")) {
    const b = line.match(/^\s*[-*]\s+([^:]+):\s*(.+?)\s*$/);
    const label = b && LABELS[b[1].trim().toLowerCase()];
    if (b && label) out.push({ label, value: b[2] });
  }
  return out;
}

export async function profileView(tx: Db): Promise<ProfileView> {
  const [doc] = await tx.query<{ id: string; body: string }>("select id, body from documents where shape='profile' and status='active' limit 1");
  if (!doc) return { docId: null, href: null, firstName: null, fields: [], work: [], know: [] };
  const who = await agentDirectory(tx);
  const authors = (await entryAuthors(tx, [doc.id])).get(doc.id);
  const fields = aboutFields(doc.body);
  const name = fields.find((f) => f.label === "Name")?.value.trim().split(/\s+/)[0] ?? null;
  const work: ProfileFact[] = [], know: ProfileFact[] = [];
  for (const entry of parseLog(doc.body).reverse()) {
    const { text, superseded } = entryWording(entry.text);
    if (superseded) continue;
    const author = authors?.get(`${entry.date}|${entry.kind}|${entry.text}`);
    const w = who(author?.agent);
    const id = noteId(doc.id, entry);
    const fact: ProfileFact = {
      id, href: noteHref("@you", id), text: text.replace(/\s*\(keywords?:[^)]*\)\s*$/i, "").trim(),
      who: author?.agent ? w.name : "Someone", kind: author?.agent ? w.kind : "generic", at: author?.at ?? `${entry.date}T12:00:00Z`,
    };
    (entry.kind === "preference" ? work : know).push(fact);
  }
  const byNew = (a: ProfileFact, b: ProfileFact) => b.at.localeCompare(a.at);
  return { docId: doc.id, href: noteHref("@you", doc.id), firstName: name, fields, work: work.sort(byNew), know: know.sort(byNew) };
}
