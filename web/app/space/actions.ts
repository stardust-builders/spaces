"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import * as m from "../../../src/manage";
import { parseLog } from "../../../src/manage";
import { issueToken, rotateToken } from "../../../src/auth";
import { requireCtx, inSpace } from "@/lib/space";
import { SESSION_COOKIE } from "@/lib/session";
import type { Result } from "@/lib/result";

// Every action returns a Result (shown as a toast by the client) and revalidates /space, so the page re-renders
// in place: no redirect, no scroll jump. Only actions that remove the page you're on redirect.

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const n = (f: FormData, k: string) => Number(f.get(k));
const refresh = () => revalidatePath("/space", "layout");
function result(res: any, ok: string): Result {
  refresh();
  if (res && typeof res === "object" && "error" in res && res.error) {
    const msg = res.error === "conflict" ? "This changed in the meantime. The page now shows the latest version; try again."
      : res.error === "not_found" ? "That item no longer exists." : res.message ?? "Couldn't save. Try again.";
    return { ok: false, message: msg };
  }
  return { ok: true, message: ok };
}

/** Confirm / edit / delete one log entry. Entries are matched by their exact line, so the current revision is used
 *  (a second click before the page refreshes doesn't fail with a stale revision; a changed line still fails safely). */
export async function entryAction(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const action = s(f, "action") as "confirm" | "edit" | "delete";
  if (!["confirm", "edit", "delete"].includes(action)) return { ok: false, message: "Unknown action" };
  const res = await inSpace(c, async (tx) => {
    const [d] = await tx.query("select revision from documents where id=$1", [s(f, "id")]);
    if (!d) return { error: "not_found" };
    return m.updateEntry(tx, c.p, { id: s(f, "id"), expected_revision: d.revision, line: s(f, "line"), action, text: s(f, "text") });
  });
  return result(res, action === "confirm" ? "Confirmed" : action === "delete" ? "Discarded. It stays in the version history." : s(f, "wasProposed") ? "Saved and confirmed" : "Saved");
}

/** Confirm every proposed entry in one document (a topic log, the profile or Unsorted). */
export async function confirmAllEntries(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const ids = s(f, "ids").split(",").filter(Boolean);
  let count = 0;
  const res = await inSpace(c, async (tx) => {
    for (const id of ids) {
      const [d] = await tx.query("select id, revision, body from documents where id=$1", [id]);
      if (!d) continue;
      let rev = d.revision;
      for (const e of parseLog(d.body).filter((x) => x.stance === "proposed")) {
        const r: any = await m.updateEntry(tx, c.p, { id, expected_revision: rev, line: e.line, action: "confirm" });
        if (r?.error) return r;
        rev = r.revision; count++;
      }
    }
    return {};
  });
  return result(res, `Confirmed ${count} ${count === 1 ? "note" : "notes"}`);
}

export async function confirmDoc(f: FormData): Promise<Result> {
  const c = await requireCtx();
  return result(await inSpace(c, (tx) => m.confirmDocument(tx, c.p, { id: s(f, "id"), expected_revision: n(f, "rev") })), "Confirmed");
}

/** Reject a proposed document change: a brand-new doc is deleted, an edit is rolled back to the previous version. */
export async function discardDoc(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const res = await inSpace(c, async (tx) => {
    const [d] = await tx.query("select id, revision, shape from documents where id=$1", [s(f, "id")]);
    if (!d) return { error: "not_found" };
    if (d.revision !== n(f, "rev")) return { error: "conflict" };
    return d.revision <= 1 ? m.deleteDocument(tx, c.p, d.id) : m.restoreRevision(tx, c.p, { id: d.id, revision: d.revision - 1 });
  });
  return result(res, "Discarded");
}

export async function editDoc(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const res: any = await inSpace(c, (tx) => m.editDocument(tx, c.p, { id: s(f, "id"), expected_revision: n(f, "rev"), body: s(f, "body").replace(/\r\n/g, "\n") }));
  if (res?.unchanged) return { ok: true, message: "No changes to save" };
  return result(res, "Saved as a new version");
}

export async function restoreDoc(f: FormData): Promise<Result> {
  const c = await requireCtx();
  return result(await inSpace(c, (tx) => m.restoreRevision(tx, c.p, { id: s(f, "id"), revision: n(f, "revision") })), "Restored as a new version");
}

export async function archiveDoc(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const status = s(f, "status") === "active" ? "active" : "archived";
  return result(await inSpace(c, (tx) => m.setDocumentStatus(tx, c.p, { id: s(f, "id"), status })), status === "active" ? "Restored from archive" : "Archived");
}

export async function deleteDoc(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const res: any = await inSpace(c, (tx) => m.deleteDocument(tx, c.p, s(f, "id")));
  if (res?.error) return result(res, "");
  refresh();
  const to = s(f, "back").startsWith("/space") ? s(f, "back") : "/space";
  redirect(`${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent("Deleted permanently")}`);
}

export async function topicStatus(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const st = s(f, "status") as "active" | "paused" | "done" | "archived";
  if (!["active", "paused", "done", "archived"].includes(st)) return { ok: false, message: "Unknown status" };
  const label = { active: "Marked active", paused: "Paused", done: "Marked done", archived: "Archived" }[st];
  return result(await inSpace(c, (tx) => m.setTopicStatus(tx, c.p, s(f, "id"), st)), label);
}

export async function deleteTopic(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const res: any = await inSpace(c, (tx) => m.deleteTopic(tx, c.p, s(f, "id")));
  if (res?.error) return result(res, "");
  refresh();
  redirect(`/space/topics?msg=${encodeURIComponent("Topic deleted permanently")}`);
}

export async function renameAgent(f: FormData): Promise<Result> {
  const c = await requireCtx();
  return result(await inSpace(c, (tx) => m.renameAgent(tx, c.p, s(f, "agent"), s(f, "name"))), "Renamed");
}

export async function renameSpace(f: FormData): Promise<Result> {
  const c = await requireCtx();
  return result(await inSpace(c, (tx) => m.renameSpace(tx, c.p, s(f, "name"))), "Space renamed");
}

export async function createKey(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const label = s(f, "label").replace(/[^\w .:-]/g, "").trim().slice(0, 40) || "access-key";
  const count = await inSpace(c, (tx) => tx.query("select count(*)::int n from api_tokens where revoked_at is null and (expires_at is null or expires_at > now())"));
  if (count[0].n >= 10) return { ok: false, message: "You already have 10 active keys. Revoke one first." };
  const token = await inSpace(c, (tx) => issueToken(tx, c.p.accountId, label));
  refresh();
  return { ok: true, message: "Key created. Copy it now.", token };
}

export async function rotateKey(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const token = await inSpace(c, (tx) => rotateToken(tx, s(f, "id"), c.p.accountId));
  refresh();
  return token ? { ok: true, message: "New key created. The old one works for 24 more hours.", token } : { ok: false, message: "Key not found" };
}

export async function revokeKey(f: FormData): Promise<Result> {
  const c = await requireCtx();
  const res = await inSpace(c, (tx) => tx.query("update api_tokens set revoked_at=now() where id=$1 and revoked_at is null returning id", [s(f, "id")]));
  return result(res.length ? {} : { error: "not_found" }, "Key revoked");
}

export async function deleteAccount(f: FormData): Promise<Result> {
  const c = await requireCtx();
  if (s(f, "confirm").trim().toLowerCase() !== "delete my account") return { ok: false, message: "Type “delete my account” to confirm" };
  await inSpace(c, (tx) => m.deleteAccount(tx, c.p));
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/?deleted=1");
}
