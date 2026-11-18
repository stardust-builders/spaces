"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import * as m from "../../../src/manage";
import { issueToken, rotateToken } from "../../../src/auth";
import { requireCtx, inSpace } from "@/lib/space";
import { SESSION_COOKIE } from "@/lib/session";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const n = (f: FormData, k: string) => Number(f.get(k));
const back = (f: FormData, fallback = "/space") => {
  const r = s(f, "back");
  return r.startsWith("/space") ? r : fallback;
};
function done(f: FormData, res: any, ok = "Saved") {
  revalidatePath("/space", "layout");
  const to = back(f);
  const sep = to.includes("?") ? "&" : "?";
  redirect(`${to}${sep}${res?.error ? `err=${encodeURIComponent(res.message ?? res.error)}` : `msg=${encodeURIComponent(ok)}`}`);
}

export async function entryAction(f: FormData) {
  const c = await requireCtx();
  const action = s(f, "action") as "confirm" | "edit" | "delete";
  const res = await inSpace(c, (tx) => m.updateEntry(tx, c.p, { id: s(f, "id"), expected_revision: n(f, "rev"), line: s(f, "line"), action, text: s(f, "text") }));
  done(f, res, action === "confirm" ? "Confirmed" : action === "delete" ? "Entry deleted" : "Entry updated");
}

export async function confirmDoc(f: FormData) {
  const c = await requireCtx();
  done(f, await inSpace(c, (tx) => m.confirmDocument(tx, c.p, { id: s(f, "id"), expected_revision: n(f, "rev") })), "Confirmed");
}

export async function editDoc(f: FormData) {
  const c = await requireCtx();
  const res = await inSpace(c, (tx) => m.editDocument(tx, c.p, { id: s(f, "id"), expected_revision: n(f, "rev"), body: s(f, "body").replace(/\r\n/g, "\n") }));
  done(f, res, "Saved as a new version");
}

export async function restoreDoc(f: FormData) {
  const c = await requireCtx();
  done(f, await inSpace(c, (tx) => m.restoreRevision(tx, c.p, { id: s(f, "id"), revision: n(f, "revision") })), "Restored as a new version");
}

export async function archiveDoc(f: FormData) {
  const c = await requireCtx();
  const status = s(f, "status") === "active" ? "active" : "archived";
  done(f, await inSpace(c, (tx) => m.setDocumentStatus(tx, c.p, { id: s(f, "id"), status })), status === "active" ? "Restored" : "Archived");
}

export async function deleteDoc(f: FormData) {
  const c = await requireCtx();
  done(f, await inSpace(c, (tx) => m.deleteDocument(tx, c.p, s(f, "id"))), "Deleted permanently");
}

export async function topicStatus(f: FormData) {
  const c = await requireCtx();
  const st = s(f, "status") as "active" | "paused" | "done" | "archived";
  if (!["active", "paused", "done", "archived"].includes(st)) return;
  done(f, await inSpace(c, (tx) => m.setTopicStatus(tx, c.p, s(f, "id"), st)), "Topic updated");
}

export async function deleteTopic(f: FormData) {
  const c = await requireCtx();
  const res = await inSpace(c, (tx) => m.deleteTopic(tx, c.p, s(f, "id")));
  f.set("back", "/space");
  done(f, res, "Topic deleted permanently");
}

export async function renameAgent(f: FormData) {
  const c = await requireCtx();
  done(f, await inSpace(c, (tx) => m.renameAgent(tx, c.p, s(f, "agent"), s(f, "name"))), "Renamed");
}

export async function renameSpace(f: FormData) {
  const c = await requireCtx();
  done(f, await inSpace(c, (tx) => m.renameSpace(tx, c.p, s(f, "name"))), "Renamed");
}

export async function createKey(_prev: unknown, f: FormData): Promise<{ token?: string; error?: string }> {
  const c = await requireCtx();
  const label = s(f, "label").replace(/[^\w .:-]/g, "").trim().slice(0, 40) || "access-key";
  const count = await inSpace(c, (tx) => tx.query("select count(*)::int n from api_tokens where revoked_at is null and (expires_at is null or expires_at > now())"));
  if (count[0].n >= 10) return { error: "You already have 10 active keys. Revoke one first." };
  const token = await inSpace(c, (tx) => issueToken(tx, c.p.accountId, label));
  revalidatePath("/space/keys");
  return { token };
}

export async function rotateKey(_prev: unknown, f: FormData): Promise<{ token?: string; error?: string }> {
  const c = await requireCtx();
  const token = await inSpace(c, (tx) => rotateToken(tx, s(f, "id"), c.p.accountId));
  revalidatePath("/space/keys");
  return token ? { token } : { error: "Key not found" };
}

export async function revokeKey(f: FormData) {
  const c = await requireCtx();
  const res = await inSpace(c, (tx) => tx.query("update api_tokens set revoked_at=now() where id=$1 and revoked_at is null returning id", [s(f, "id")]));
  done(f, res.length ? {} : { error: "not_found" }, "Key revoked");
}

export async function deleteAccount(f: FormData) {
  const c = await requireCtx();
  if (s(f, "confirm").trim().toLowerCase() !== "delete my space") {
    f.set("back", "/space/settings");
    return done(f, { error: "Type “delete my space” to confirm" });
  }
  await inSpace(c, (tx) => m.deleteAccount(tx, c.p));
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/?deleted=1");
}
