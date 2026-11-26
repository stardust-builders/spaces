/**
 * 5. Regressions for oddities seen in prod. Each asserts the DESIRED behaviour; current failures are known bugs.
 *  (a) get_context lists several bullets with the same document id (Welcome to Spaces x3).          -> bug (minor)
 *  (b) profile Name = email handle when WorkOS has no first name.        -> bug; tested in e2e/web-app (needs web signup)
 *  (c) remember into a brand-new topic returns revision 2 (log created at rev 1, then appended).   -> by design, see FINDINGS
 */
import { afterAll, beforeAll, describe, expect } from "vitest";
import { cleanupCreated, createTestAccount, type TestAccount } from "../lib/accounts.js";
import { testDb } from "../lib/db.js";
import { connectAgent, marker, type Agent } from "../lib/mcp.js";
import { check, knownBug, soft } from "../lib/report.js";

const db = testDb();
let acct: TestAccount;
let A: Agent;
beforeAll(async () => {
  acct = await createTestAccount(db, "oddities", ["e2e-odd"]);
  A = await connectAgent(acct.tokens["e2e-odd"], { name: "e2e-odd" });
});
afterAll(async () => { await A?.close(); await cleanupCreated(db); await db.close(); });

/** Bullets of a get_context section with their trailing (id `…`). */
function bullets(md: string, section: string): { text: string; id: string | null }[] {
  const part = md.split(/\n## /).find((s) => s.startsWith(section)) ?? "";
  return part.split("\n").filter((l) => l.startsWith("- ")).map((l) => ({ text: l, id: l.match(/\(id `([^`]+)`\)\s*(\*\(.*\)\*)?$/)?.[1] ?? null }));
}

describe("(a) duplicate bullets per document in get_context", () => {
  let md = "";
  beforeAll(async () => { md = await A.tool("get_context", { task: "how does Spaces work" }); });

  check("fresh space: 'how does Spaces work' returns Getting Started notes", () => {
    expect(bullets(md, "Relevant").some((b) => b.text.includes("Welcome to Spaces"))).toBe(true);
  });

  knownBug("ODD-A-DUP-IDS", "each Relevant bullet points to a distinct id (same-document sections grouped or anchored)", () => {
    const bs = bullets(md, "Relevant");
    expect(bs.length, "Relevant section has bullets").toBeGreaterThan(2);
    expect(bs.filter((b) => !b.id).map((b) => b.text), "every bullet ends with (id `…`)").toEqual([]);
    const ids = bs.map((b) => b.id) as string[];
    const dup = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    const titles = dup.map((id) => `${bullets(md, "Relevant").find((b) => b.id === id)!.text.slice(2, 30)}… x${ids.filter((x) => x === id).length}`);
    expect(dup, `repeated ids: ${titles.join("; ")}`).toEqual([]);
  });

  check("an empty profile is not offered as a 'Relevant' hit (soft)", () => {
    const hit = bullets(md, "Relevant").find((b) => /^- profile — /.test(b.text));
    soft("empty profile not listed as relevant", !hit, hit ? `listed: "${hit.text.slice(0, 90)}"` : "not listed");
  });
});

describe("(c) remember into a brand-new topic", () => {
  let r: any;
  beforeAll(async () => {
    r = await A.tool("remember", { note: `Adopted a ${marker("cat")} kitten named Miso on November 20.`, topic: `pets-${marker("t")}`, kind: "fact" });
  });

  check("returns the document's real current revision; history is contiguous and fully attributed", async () => {
    expect(r).toMatchObject({ status: "saved", created_topic: true });
    const [d] = await db.query("select revision, body from documents where id=$1", [r.id]);
    expect(r.revision).toBe(d.revision);
    const revs = await db.query("select revision, change_kind, stance, agent_client_id, body from revisions where document_id=$1 order by revision", [r.id]);
    expect(revs.map((x: any) => x.revision)).toEqual(Array.from({ length: d.revision }, (_, i) => i + 1));
    for (const x of revs) expect(x.agent_client_id).toBe("e2e-odd");
    const shape = revs.map((x: any) => `rev${x.revision} ${x.change_kind}/${x.stance}${x.body.includes("- 20") ? "" : " (header only)"}`).join(", ");
    // Decision (FINDINGS F5): two revisions for one call is by design (the log document is created, then the note is
    // appended), so revision 2 is correct. The 'proposed' stance on the empty create is cosmetic.
    soft("first note in a new topic is a single revision", d.revision === 1, `revision ${d.revision}: ${shape}`);
    return shape;
  });

  check("the topic overview is created too, attributed to the same app", async () => {
    const [o] = await db.query("select d.revision, r.agent_client_id, r.stance from documents d join revisions r on r.document_id=d.id and r.revision=d.revision where d.path=$1 and d.account_id=$2", [`/topics/${r.topic}/overview`, acct.accountId]);
    expect(o).toMatchObject({ revision: 1, agent_client_id: "e2e-odd" });
  });
});
