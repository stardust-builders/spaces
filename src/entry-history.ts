import { parseLog, type LogEntry } from "./manage.js";
import { entryId, entryWording } from "./retrieval.js";

export interface EntryRevision {
  revision: number;
  body: string;
  change_kind: string;
  agent_client_id: string | null;
  created_at: Date | string;
}

export const noteId = (documentId: string, entry: LogEntry) =>
  entryId({ document_id: documentId, entry_date: entry.date, text: entryWording(entry.text).text });

/** Follow one line back through snapshots. Only a single-entry edit can establish a wording change. */
export function entryHistory(line: LogEntry, revisions: EntryRevision[]) {
  const history: { version: EntryRevision; entry: LogEntry }[] = [];
  let current = line;
  for (let i = revisions.length - 1; i >= 0; i--) {
    const version = revisions[i];
    const previous = revisions[i - 1];
    const old = previous ? parseLog(previous.body) : [];
    if (old.some((entry) => entry.line === current.line)) continue;

    history.push({ version, entry: current });
    const sameNote = old.find((entry) => entry.date === current.date && entry.kind === current.kind
      && entryWording(entry.text).text === entryWording(current.text).text);
    if (sameNote) {
      current = sameNote;
      continue;
    }
    if (version.change_kind !== "edit_entry") break;
    const present = new Set(parseLog(version.body).map((entry) => entry.line));
    const removed = old.filter((entry) => !present.has(entry.line) && entry.date === current.date && entry.kind === current.kind);
    if (removed.length !== 1) break;
    current = removed[0];
  }
  return history;
}
