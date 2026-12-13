import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db.js";
import * as core from "../src/core.js";
import { freshDb, newPrincipal } from "./helpers.js";

let db: Db;
let p: core.Principal;
let other: core.Principal;
let topicId: string;
let overviewId: string;
let logId: string;

beforeAll(async () => {
  db = await freshDb();
  p = await newPrincipal(db, "claude-code");
  other = await newPrincipal(db, "intruder");
  const res: any = await core.write(db, p, {
    stance: "confirmed", shape: "overview",
    create_topic: { title: "Spaces product", slug: "spaces-product", summary: "Shared context MCP service", confirm: true },
    fields: { title: "Spaces product", body: "# Spaces product\n\n## Current state\n\nPlanning.\n\n## Open questions\n\nAuth provider?\n", summary: "Shared context MCP service" },
  });
  topicId = res.topic_id; overviewId = res.id;
  const log: any = await core.write(db, p, { stance: "confirmed", shape: "log", topic_id: topicId, append: { body: "Decided: Postgres on Neon." } });
  logId = log.id;
});

describe("bootstrap", () => {
  it("returns guide, skill summaries and topic map, not full corpus", async () => {
    const b: any = await core.bootstrap(db, p);
    expect(b.root_guide.body).toContain("Finding and saving notes");
    expect(b.skills).toEqual([expect.objectContaining({ title: "maintaining-context", path: "/skills/maintaining-context/SKILL.md", summary: expect.stringContaining("clean") })]);
    expect(b.skills[0].body).toBeUndefined();
    expect(b.topics).toEqual([expect.objectContaining({ id: topicId, slug: "spaces-product", status: "active", visibility: "private", summary: "Shared context MCP service", overview_id: overviewId, log_id: logId })]);
    expect(b.profile.path).toBe("/profile");
  });
});

describe("write: create", () => {
  it("builds paths server-side and rejects free-form paths / unknown shapes / missing stance", async () => {
    expect((await core.read(db, p, { id: overviewId }) as any).path).toBe("/topics/spaces-product/overview");
    expect(await core.write(db, p, { stance: "confirmed", shape: "artifact", slug: "x", topic_id: topicId, path: "/anywhere" })).toMatchObject({ error: "invalid_path" });
    expect(await core.write(db, p, { stance: "confirmed", shape: "folder", slug: "x" })).toMatchObject({ error: "unknown_shape" });
    expect(await core.write(db, p, { stance: "confirmed", shape: "artifact", slug: "Bad Slug/../x", topic_id: topicId })).toMatchObject({ error: "invalid_path" });
    expect(await core.write(db, p, { shape: "artifact", slug: "x", topic_id: topicId })).toMatchObject({ error: "stance_required" });
    expect(await core.write(db, p, { stance: "maybe", shape: "artifact", slug: "x", topic_id: topicId })).toMatchObject({ error: "stance_required" });
  });

  it("records provenance on revisions", async () => {
    const r: any = await core.read(db, p, { id: logId });
    expect(r.provenance).toMatchObject({ actor_account_id: p.accountId, agent_client_id: "claude-code", stance: "confirmed" });
  });

  it("path collision returns existing id+revision and inserts nothing", async () => {
    const before = await db.query("select count(*)::int n from documents");
    const res = await core.write(db, p, { stance: "confirmed", shape: "log", topic_id: topicId });
    expect(res).toMatchObject({ error: "path_collision", id: logId, path: "/topics/spaces-product/log", revision: 1 });
    const prof: any = await core.write(db, p, { stance: "confirmed", shape: "profile", fields: { title: "Profile 2" } });
    expect(prof.error).toBe("path_collision");
    expect(await db.query("select count(*)::int n from documents")).toEqual(before);
  });

  it("similar title returns candidates until confirm_create", async () => {
    const a: any = await core.write(db, p, { stance: "confirmed", shape: "artifact", slug: "pricing-memo", topic_id: topicId, fields: { title: "Pricing memo", body: "Free tier first." } });
    expect(a.created).toBe(true);
    const b: any = await core.write(db, p, { stance: "proposed", shape: "artifact", slug: "pricing-memo-v2", topic_id: topicId, fields: { title: "Pricing memo v2", body: "x" } });
    expect(b.error).toBe("confirm_create");
    expect(b.candidates[0].id).toBe(a.id);
    const c: any = await core.write(db, p, { stance: "proposed", shape: "artifact", slug: "pricing-memo-v2", topic_id: topicId, fields: { title: "Pricing memo v2", body: "x" }, confirm_create: true });
    expect(c).toMatchObject({ created: true, path: "/topics/spaces-product/artifacts/pricing-memo-v2" });
  });

  it("rolls back the new topic when its artifact needs confirmation", async () => {
    const owner = await newPrincipal(db, "create-rollback");
    const existing = await core.write(db, owner, {
      stance: "confirmed", shape: "artifact", slug: "release-calendar",
      fields: { title: "Release calendar" },
      create_topic: { title: "Planning", slug: "planning", confirm: true },
    });
    expect(existing).toMatchObject({ created: true });

    const input: core.WriteInput = {
      stance: "confirmed", shape: "artifact", slug: "release-calendar-v2",
      fields: { title: "Release calendar v2" },
      create_topic: { title: "Operations", slug: "operations", confirm: true },
    };
    const rejected = await db.transaction((tx) => core.write(tx, owner, input));
    expect(rejected).toMatchObject({ error: "confirm_create", candidates: [expect.objectContaining({ id: existing.id })] });
    expect(await db.query("select id from topics where space_id=$1 and slug=$2", [owner.spaceId, "operations"])).toEqual([]);
    expect(await db.query("select id from documents where space_id=$1 and path=$2", [owner.spaceId, "/topics/operations/overview"])).toEqual([]);

    const created = await db.transaction((tx) => core.write(tx, owner, { ...input, confirm_create: true }));
    expect(created).toMatchObject({ created: true, path: "/topics/operations/artifacts/release-calendar-v2" });
    expect(await db.query("select shape from documents where topic_id=$1 order by shape", [created.topic_id]))
      .toEqual([{ shape: "artifact" }, { shape: "overview" }]);
  });

  it("topic creation needs confirm, is private by default, and checks similar topics", async () => {
    expect(await core.write(db, p, { stance: "confirmed", shape: "overview", create_topic: { title: "Hiring", slug: "hiring" } })).toMatchObject({ error: "confirm_required" });
    const t: any = await core.write(db, p, { stance: "confirmed", shape: "artifact", slug: "jd", fields: { title: "Job description" }, create_topic: { title: "Hiring", slug: "hiring", confirm: true } });
    expect(t.created).toBe(true);
    const [row] = await db.query("select visibility from topics where id=$1", [t.topic_id]);
    expect(row.visibility).toBe("private");
    const docs = await db.query("select shape from documents where topic_id=$1 order by shape", [t.topic_id]);
    expect(docs.map((d) => d.shape)).toEqual(["artifact", "overview"]); // starter overview
    expect(await core.write(db, p, { stance: "confirmed", shape: "overview", create_topic: { title: "Spaces products", slug: "spaces-products", confirm: true } })).toMatchObject({ error: "confirm_create" });
  });

  it("skills must be valid SKILL.md", async () => {
    expect(await core.write(db, p, { stance: "confirmed", shape: "skill", slug: "code-review", fields: { body: "no frontmatter" } })).toMatchObject({ error: "invalid_skill" });
    const ok: any = await core.write(db, p, { stance: "confirmed", shape: "skill", slug: "code-review", fields: { title: "code-review", body: "---\nname: code-review\ndescription: Review PRs for correctness first.\n---\n\n# Steps\n" } });
    expect(ok.path).toBe("/skills/code-review/SKILL.md");
    const b: any = await core.bootstrap(db, p);
    expect(b.skills.find((s: any) => s.id === ok.id).summary).toBe("Review PRs for correctness first.");
  });

  it("inbox defaults to today's dated doc", async () => {
    const r: any = await core.write(db, p, { stance: "proposed", shape: "inbox", append: { body: "Look into Graphiti later." } });
    expect(r.path).toBe(`/inbox/${new Date().toISOString().slice(0, 10)}`);
    expect((await core.bootstrap(db, p) as any).inbox_today.id).toBe(r.id);
  });
});

describe("write: update", () => {
  it("stale expected_revision -> conflict, nothing modified; reread then succeed", async () => {
    const r1: any = await core.read(db, p, { id: overviewId });
    const ok: any = await core.write(db, p, { id: overviewId, expected_revision: r1.revision, stance: "confirmed", replace_section: { heading: "Current state", body: "Spike in progress." } });
    expect(ok.revision).toBe(r1.revision + 1);
    const stale: any = await core.write(db, p, { id: overviewId, expected_revision: r1.revision, stance: "confirmed", fields: { body: "clobber" } });
    expect(stale).toMatchObject({ error: "conflict", id: overviewId, current_revision: ok.revision });
    const r2: any = await core.read(db, p, { id: overviewId });
    expect(r2.body).not.toContain("clobber");
    const again: any = await core.write(db, p, { id: overviewId, expected_revision: r2.revision, stance: "proposed", replace_section: { heading: "Open questions", body: "WorkOS vs Clerk." } });
    expect(again.revision).toBe(r2.revision + 1);
  });

  it("section replace leaves other sections intact", async () => {
    const r: any = await core.read(db, p, { id: overviewId });
    expect(r.body).toBe("# Spaces product\n\n## Current state\n\nSpike in progress.\n\n## Open questions\n\nWorkOS vs Clerk.\n");
    expect(r.provenance.stance).toBe("proposed");
  });

  it("log append keeps earlier entries; full replace on log is refused", async () => {
    const r: any = await core.read(db, p, { id: logId });
    const a: any = await core.write(db, p, { id: logId, expected_revision: r.revision, stance: "proposed", append: { body: "Maybe use WorkOS." } });
    const r2: any = await core.read(db, p, { id: logId });
    expect(r2.body.startsWith(r.body.trimEnd())).toBe(true);
    expect(r2.body).toMatch(/· proposed\n\nMaybe use WorkOS\./);
    expect(await core.write(db, p, { id: logId, expected_revision: a.revision, stance: "confirmed", fields: { body: "rewrite" } })).toMatchObject({ error: "append_only" });
    const revs = await db.query("select revision, stance, change_kind from revisions where document_id=$1 order by revision", [logId]);
    expect(revs).toEqual([{ revision: 1, stance: "confirmed", change_kind: "create" }, { revision: 2, stance: "proposed", change_kind: "append" }]);
  });

  it("profile correction updates in place", async () => {
    const b: any = await core.bootstrap(db, p);
    const r: any = await core.read(db, p, { id: b.profile.id });
    await core.write(db, p, { id: r.id, expected_revision: r.revision, stance: "confirmed", replace_section: { heading: "Preferences", body: "- Concise answers." } });
    const r2: any = await core.read(db, p, { id: r.id });
    await core.write(db, p, { id: r.id, expected_revision: r2.revision, stance: "confirmed", replace_section: { heading: "Preferences", body: "- Concise answers, bullet points." } });
    const r3: any = await core.read(db, p, { id: r.id });
    expect(r3.body.match(/Concise/g)).toHaveLength(1);
    expect(await db.query("select count(*)::int n from documents where space_id=$1 and shape='profile'", [p.spaceId])).toEqual([{ n: 1 }]);
  });

  it("archive hides from search and topic archive hides from bootstrap", async () => {
    const s: any = await core.search(db, p, { query: "Job description" });
    const jd = s.results.find((x: any) => x.topic?.title?.toLowerCase().includes("hiring")) ?? s.results[0];
    await core.write(db, p, { id: jd.id, expected_revision: jd.revision, stance: "confirmed", fields: { status: "archived" }, topic_update: { status: "archived" } });
    expect((await core.search(db, p, { query: "Job description" }) as any).results.find((x: any) => x.id === jd.id)).toBeUndefined();
    expect((await core.search(db, p, { query: "Job description", include_archived: true }) as any).results.map((x: any) => x.id)).toContain(jd.id);
    expect((await core.bootstrap(db, p) as any).topics.map((t: any) => t.slug)).not.toContain("hiring");
  });
});

describe("search", () => {
  it("ranks full-text hits, tolerates typos, filters, lists with empty query, paginates", async () => {
    const r: any = await core.search(db, p, { query: "Neon" });
    expect(r.results[0].id).toBe(logId);
    expect(r.results[0].snippet).toContain("Neon");
    expect(r.results[0].topic).toEqual({ id: topicId, title: "Spaces product" });
    const typo: any = await core.search(db, p, { query: "Pricng memo" });
    expect(typo.results.length).toBeGreaterThan(0);
    const list: any = await core.search(db, p, { shape: "artifact", topic_id: topicId });
    expect(list.results.map((x: any) => x.path).sort()).toEqual(["/topics/spaces-product/artifacts/pricing-memo", "/topics/spaces-product/artifacts/pricing-memo-v2"]);
    const page1: any = await core.search(db, p, { limit: 2 });
    expect(page1.results).toHaveLength(2);
    const page2: any = await core.search(db, p, { limit: 2, cursor: page1.next_cursor });
    expect(page2.results[0].id).not.toBe(page1.results[0].id);
  });

  it("finds Hebrew content (exact word and partial/prefixed word)", async () => {
    await core.write(db, p, { stance: "confirmed", shape: "artifact", slug: "hebrew-notes", topic_id: topicId, fields: { title: "סיכום פגישה", body: "החלטנו להשתמש ב-Postgres לחיפוש בעברית ובאנגלית." } });
    const exact: any = await core.search(db, p, { query: "להשתמש" });
    expect(exact.results[0].title).toBe("סיכום פגישה");
    const partial: any = await core.search(db, p, { query: "חיפוש" }); // stored as "לחיפוש" (prefixed)
    expect(partial.results.map((x: any) => x.title)).toContain("סיכום פגישה");
    const title: any = await core.search(db, p, { query: "פגישה" });
    expect(title.results[0].title).toBe("סיכום פגישה");
  });
});

describe("isolation", () => {
  it("another account cannot read, search, write, or attach to foreign topics", async () => {
    expect(await core.read(db, other, { id: overviewId })).toMatchObject({ error: "not_found" });
    expect((await core.search(db, other, { query: "Neon" }) as any).results).toEqual([]);
    expect(await core.write(db, other, { id: overviewId, expected_revision: 1, stance: "confirmed", fields: { body: "x" } })).toMatchObject({ error: "not_found" });
    expect(await core.write(db, other, { stance: "confirmed", shape: "artifact", slug: "x", topic_id: topicId })).toMatchObject({ error: "not_found" });
    expect((await core.bootstrap(db, other) as any).topics).toEqual([]);
    // forged space id in principal with a real account still fails
    expect(await core.read(db, { ...other, spaceId: p.spaceId }, { id: overviewId })).toMatchObject({ error: "not_found" });
  });
});

describe("export", () => {
  it("produces a Markdown tree matching path templates with frontmatter", async () => {
    const files = await core.exportSpace(db, p);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["/guide.md", "/profile.md", "/skills/maintaining-context/SKILL.md", "/topics/spaces-product/overview.md", "/topics/spaces-product/log.md"]));
    expect(files["/topics/spaces-product/log.md"]).toMatch(/^---\nid: "[0-9a-f-]+"[\s\S]*stance: "proposed"[\s\S]*topic: "spaces-product"/);
    expect(files["/skills/maintaining-context/SKILL.md"]).toMatch(/^---\nname: maintaining-context/);
  });
});

describe("create_topic parent", () => {
  it("rejects a parent topic from another space and accepts one from its own", async () => {
    const foreign: any = await core.write(db, other, { stance: "confirmed", shape: "overview",
      create_topic: { title: "Intruder topic", slug: "intruder-topic", confirm: true }, fields: { title: "Intruder topic", body: "# Intruder" } });
    const mk = (slug: string, parent_id: string) => core.write(db, p, { stance: "confirmed", shape: "overview", confirm_create: true,
      create_topic: { title: slug, slug, parent_id, confirm: true }, fields: { title: slug, body: "# " + slug } } as any);
    expect(await mk("child-of-foreign", foreign.topic_id)).toMatchObject({ error: "invalid_input" });
    expect(await mk("child-of-garbage", "not-a-uuid")).toMatchObject({ error: "invalid_input" });
    const ok: any = await mk("child-of-own", topicId);
    expect(ok.error).toBeUndefined();
    expect(ok.topic_id).toBeTruthy();
  });
});
