/**
 * Management operations for the web app ("Your space"): review, edit, confirm, delete, restore, rename,
 * keys and account deletion. Every function expects to run inside scoped() (row-level security).
 * Web edits are recorded with agent id "web" and stance "confirmed" (the user did it).
 */
import type { Db } from "./db.js";
import { checkQuota, type Principal, type Stance } from "./core.js";
import { buildPath, LIMITS } from "./config.js";
import { indexAfterWrite } from "./retrieval.js";

export const LOG_LINE = /^- (\d{4}-\d{2}-\d{2}) · (proposed|confirmed) · (\w+) — (.*)$/;

export interface LogEntry { index: number; line: string; date: string; stance: Stance; kind: string; text: string }

export function parseLog(body: string): LogEntry[] {
  return body.split("\n").flatMap((line, index) => {
    const m = line.match(LOG_LINE);
    return m ? [{ index, line, date: m[1], stance: m[2] as Stance, kind: m[3], text: m[4] }] : [];
  });
}

type Err = { error: string; message?: string; current_revision?: number };
const err = (error: string, message?: string, extra: object = {}): Err => ({ error, ...(message ? { message } : {}), ...extra });

async function lockDoc(db: Db, p: Principal, id: string) {
  const [d] = await db.query("select * from documents where id=$1 and space_id=$2 for update", [id, p.spaceId]);
  return d ?? null;
}

export async function newRevision(db: Db, p: Principal, d: any, body: string, kind: string, stance: Stance = "confirmed", status = d.status) {
  const revision = d.revision + 1;
  await db.query("update documents set body=$1, status=$2, revision=$3, updated_at=now() where id=$4", [body, status, revision, d.id]);
  await db.query(
    `insert into revisions (document_id, account_id, space_id, revision, title, body, summary, status, metadata, actor_account_id, agent_client_id, stance, change_kind)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [d.id, p.accountId, p.spaceId, revision, d.title, body, d.summary, status, JSON.stringify(d.metadata ?? {}), p.actorAccountId, p.agentClientId, stance, kind]);
  if (d.topic_id) await db.query("update topics set updated_at=now() where id=$1", [d.topic_id]);
  return { id: d.id, revision };
}

/** Publish web edits with best-effort indexing in the same transaction.
 *  Every revision stores a full body, so it grows the space's bytes: enforce the byte quota unless the change
 *  only removes or hides content (deleting an entry, archiving, discarding a proposed change). */
async function editRevision(db: Db, p: Principal, d: any, body: string, kind: string, stance?: Stance, status?: string, { quota = true } = {}) {
  if (quota) {
    const full = await checkQuota(db, p);
    if (full) return full;
  }
  const revised = await newRevision(db, p, d, body, kind, stance, status);
  await indexAfterWrite(db, p, [revised.id]);
  return revised;
}

/** Confirm, edit or delete one `- date · stance · kind — text` entry in a log/profile/inbox body. */
export async function updateEntry(db: Db, p: Principal, input: { id: string; expected_revision: number; line: string; action: "confirm" | "edit" | "delete"; text?: string }) {
  const d = await lockDoc(db, p, input.id);
  if (!d) return err("not_found");
  if (d.revision !== input.expected_revision) return err("conflict", "This was changed elsewhere; reload and try again.", { current_revision: d.revision });
  const lines: string[] = d.body.split("\n");
  const i = lines.indexOf(input.line);
  const m = i >= 0 ? lines[i].match(LOG_LINE) : null;
  if (!m) return err("not_found", "entry not found");
  if (input.action === "delete") lines.splice(i, 1);
  else {
    const text = input.action === "edit" ? (input.text ?? "").replace(/\s+/g, " ").trim() : m[4];
    if (!text) return err("invalid_input", "text is required");
    if (text.length > 2000) return err("limit", "entry too long (max 2000 chars)");
    lines[i] = `- ${m[1]} · confirmed · ${m[3]} — ${text}`;
  }
  return editRevision(db, p, d, lines.join("\n"), `${input.action}_entry`, undefined, undefined, { quota: input.action !== "delete" });
}

/** Mark the current revision as confirmed by the user (no content change). */
export async function confirmDocument(db: Db, p: Principal, input: { id: string; expected_revision: number }) {
  const d = await lockDoc(db, p, input.id);
  if (!d) return err("not_found");
  if (d.revision !== input.expected_revision) return err("conflict", "This was changed elsewhere; reload and try again.", { current_revision: d.revision });
  return editRevision(db, p, d, d.body, "confirm");
}

/** Replace a document body from the web editor. */
export async function editDocument(db: Db, p: Principal, input: { id: string; expected_revision: number; body: string }) {
  if (Buffer.byteLength(input.body) > LIMITS.bodyBytes) return err("limit", `body exceeds ${LIMITS.bodyBytes} bytes`);
  const d = await lockDoc(db, p, input.id);
  if (!d) return err("not_found");
  if (d.revision !== input.expected_revision) return err("conflict", "This was changed elsewhere; reload and try again.", { current_revision: d.revision });
  if (d.body === input.body) return { id: d.id, revision: d.revision, unchanged: true };
  return editRevision(db, p, d, input.body, "replace");
}

/** Restore an older revision's body as a new confirmed revision. `discard` (rolling back a proposed change) skips
 *  the byte quota so a full space can still reject what an agent wrote. */
export async function restoreRevision(db: Db, p: Principal, input: { id: string; revision: number }, { discard = false } = {}) {
  const d = await lockDoc(db, p, input.id);
  if (!d) return err("not_found");
  const [r] = await db.query("select body from revisions where document_id=$1 and revision=$2", [d.id, input.revision]);
  if (!r) return err("not_found", "revision not found");
  return editRevision(db, p, d, r.body, "restore", "confirmed", "active", { quota: !discard });
}

export async function setDocumentStatus(db: Db, p: Principal, input: { id: string; status: "active" | "archived" }) {
  const d = await lockDoc(db, p, input.id);
  if (!d) return err("not_found");
  if (["guide", "profile"].includes(d.shape)) return err("forbidden", "the guide and profile can't be archived");
  return editRevision(db, p, d, d.body, "meta", "confirmed", input.status, { quota: input.status !== "archived" });
}

/** Permanently delete a document and its whole history. */
export async function deleteDocument(db: Db, p: Principal, id: string) {
  const d = await lockDoc(db, p, id);
  if (!d) return err("not_found");
  if (["guide", "profile"].includes(d.shape)) return err("forbidden", "the guide and profile can't be deleted (edit them instead)");
  await db.query("delete from revisions where document_id=$1", [id]);
  await db.query("delete from documents where id=$1", [id]);
  return { deleted: id };
}

/** Permanently delete a topic, its documents and their history. Child topics are detached, not deleted. */
export async function deleteTopic(db: Db, p: Principal, topicId: string) {
  const [t] = await db.query("select id from topics where id=$1 and space_id=$2", [topicId, p.spaceId]);
  if (!t) return err("not_found");
  await db.query("delete from revisions where document_id in (select id from documents where topic_id=$1)", [topicId]);
  await db.query("delete from documents where topic_id=$1", [topicId]);
  await db.query("update topics set parent_id=null where parent_id=$1", [topicId]);
  await db.query("delete from topics where id=$1", [topicId]);
  return { deleted: topicId };
}

export async function setTopicStatus(db: Db, p: Principal, topicId: string, status: "active" | "paused" | "done" | "archived") {
  const rows = await db.query("update topics set status=$1, updated_at=now() where id=$2 and space_id=$3 returning id", [status, topicId, p.spaceId]);
  return rows.length ? { id: topicId, status } : err("not_found");
}

export async function renameAgent(db: Db, p: Principal, agentId: string, name: string) {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 40);
  const rows = await (db.control ?? db).query("update agents set display_name=$1 where account_id=$2 and agent_id=$3 returning agent_id", [clean || null, p.accountId, agentId]);
  return rows.length ? { agent_id: agentId, display_name: clean || null } : err("not_found");
}

export async function renameSpace(db: Db, p: Principal, name: string) {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!clean) return err("invalid_input", "name is required");
  await (db.control ?? db).query("update spaces set name=$1 where id=$2", [clean, p.spaceId]);
  return { name: clean };
}

/** GDPR erasure: everything the account owns. Run inside scoped() for the account's own space. */
export async function deleteAccount(db: Db, p: Principal) {
  for (const sql of [
    "delete from revisions where account_id=$1",
    "delete from documents where account_id=$1",
    "update topics set parent_id=null where account_id=$1",
    "delete from topics where account_id=$1",
  ]) await db.query(sql, [p.accountId]);
  for (const sql of [
    "delete from api_tokens where account_id=$1",
    "delete from agents where account_id=$1",
    "delete from tool_calls where account_id=$1",
    "delete from calls where account_id=$1",
    "delete from spaces where account_id=$1",
    "delete from accounts where id=$1",
  ]) await (db.control ?? db).query(sql, [p.accountId]);
  return { deleted: p.accountId };
}

/** Bring back one removed line, without changing other entries in its document. */
export async function restoreDeletedEntry(db: Db, p: Principal, input: { id: string; revision: number; line: string }) {
  const d = await lockDoc(db, p, input.id);
  const entry = parseLog(input.line)[0];
  if (!d || !entry || entry.line !== input.line || d.status !== "active") return err("not_found");
  const [removed] = await db.query(
    `select prev.body previous, cur.body current from revisions cur
       join revisions prev on prev.document_id=cur.document_id and prev.revision=cur.revision-1
      where cur.document_id=$1 and cur.revision=$2 and cur.change_kind='delete_entry'`, [input.id, input.revision]);
  if (!removed?.previous.split("\n").includes(input.line) || removed.current.split("\n").includes(input.line)) return err("not_found");
  if (d.body.split("\n").includes(input.line)) return err("conflict");
  const body = appendLogLine(d.body, d.shape, input.line);
  if (Buffer.byteLength(body) > LIMITS.bodyBytes) return err("limit", "This topic is full.");
  return editRevision(db, p, d, body, "restore_entry");
}

export async function moveEntryBetweenDocs(db: Db, p: Principal, input: { id: string; targetId: string; line: string }, { indexMove = true } = {}) {
  if (input.id === input.targetId) return err("invalid_input", "The note is already there.");
  const docs = await db.query("select * from documents where id=any($1::uuid[]) and space_id=$2 order by id for no key update",
    [[input.id, input.targetId], p.spaceId]);
  const source = docs.find((d) => d.id === input.id);
  const target = docs.find((d) => d.id === input.targetId);
  if (!source || !target || source.status !== "active" || target.status !== "active") return err("not_found");
  const lines = source.body.split("\n");
  const index = lines.indexOf(input.line);
  if (index < 0 || !LOG_LINE.test(input.line)) return err("not_found");
  if (target.body.split("\n").includes(input.line)) return err("conflict", "That topic already has this note.");
  const body = appendLogLine(target.body, target.shape, input.line);
  if (Buffer.byteLength(body) > LIMITS.bodyBytes) return err("limit", "This topic is full.");
  const full = await checkQuota(db, p);
  if (full) return full;
  lines.splice(index, 1);
  await newRevision(db, p, source, lines.join("\n"), "move_out");
  const moved = await newRevision(db, p, target, body, "move_in");
  if (indexMove) await indexAfterWrite(db, p, [source.id, target.id]);
  return moved;
}

function appendLogLine(body: string, shape: string, line: string) {
  if (shape !== "profile") return `${body.trimEnd()}\n${line}\n`;
  const lines = body.trimEnd().split("\n");
  const start = lines.indexOf("## Remembered");
  if (start < 0) return `${lines.join("\n")}\n\n## Remembered\n${line}\n`;
  const next = lines.findIndex((text, index) => index > start && /^#{1,2} /.test(text));
  lines.splice(next < 0 ? lines.length : next, 0, line);
  return lines.join("\n") + "\n";
}

export async function moveArtifact(db: Db, p: Principal, input: { id: string; topicId: string }) {
  const d = await lockDoc(db, p, input.id);
  const [topic] = await db.query("select id, slug from topics where id=$1 and space_id=$2 and kind='user' and status<>'archived'",
    [input.topicId, p.spaceId]);
  if (!d || !topic || d.shape !== "artifact" || d.status !== "active") return err("not_found");
  if (d.topic_id === topic.id) return err("invalid_input", "The document is already there.");
  const path = buildPath("artifact", d.slug, topic.slug);
  const [other] = await db.query("select id from documents where space_id=$1 and path=$2", [p.spaceId, path]);
  if (other) return err("conflict", "That topic already has a document with this name.");
  const full = await checkQuota(db, p); // before moving: a rejected revision must not leave the path changed
  if (full) return full;
  await db.query("update documents set topic_id=$1, path=$2 where id=$3", [topic.id, path, d.id]);
  await db.query("update topics set updated_at=now() where id=$1", [d.topic_id]);
  return editRevision(db, p, { ...d, topic_id: topic.id }, d.body, "move", undefined, undefined, { quota: false });
}
