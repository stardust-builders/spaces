import type { Db } from "./db.js";
import { scoped } from "./scope.js";
import { entryHistory, noteId, type EntryRevision } from "./entry-history.js";
import { parseLog } from "./manage.js";
import {
  APPEND_ONLY_SHAPES, CREATABLE_SHAPES, QUOTAS, DATE_RE, LIMITS, SIMILAR_TITLE_CHECK, SIMILARITY_THRESHOLD,
  SLUG_RE, TOPIC_SHAPES, buildPath, type Shape,
} from "./config.js";
import { GETTING_STARTED, MAINTAIN_SKILL, ROOT_GUIDE } from "./seed.js";
import { ensureIndex, ENTRY_ID_RE, retrieve, type Hit } from "./retrieval.js";

/** Who is calling. Resolved by an Authenticator; never taken from tool input. */
export interface Principal {
  accountId: string;
  spaceId: string;
  actorAccountId: string;
  agentClientId: string | null; // credential's client (token label today, OAuth client_id later)
}

export type Stance = "confirmed" | "proposed";
export type ToolError = { error: string; message?: string; [k: string]: unknown };

const err = (error: string, message?: string, extra: Record<string, unknown> = {}): ToolError => ({ error, ...(message ? { message } : {}), ...extra });
const today = () => new Date().toISOString().slice(0, 10);

// ---------- account bootstrap ----------

export async function createAccount(db: Db, opts: { email?: string; externalId?: string; spaceName?: string; gettingStarted?: boolean } = {}) {
  return db.transaction(async (tx) => {
    const [acc] = await tx.query<{ id: string }>("insert into accounts (email, external_id) values ($1,$2) returning id", [opts.email ?? null, opts.externalId ?? null]);
    const [sp] = await tx.query<{ id: string }>("insert into spaces (account_id, name) values ($1,$2) returning id", [acc.id, opts.spaceName ?? "Personal"]);
    const p: Principal = { accountId: acc.id, spaceId: sp.id, actorAccountId: acc.id, agentClientId: "system" };
    // Starter content is tenant data: write it inside the new space's scope (row-level security applies).
    await scoped(tx, p, async (stx) => {
      await seedBasics(stx, p);
      if (opts.gettingStarted) await seedGettingStarted(stx, { ...p, agentClientId: "spaces" });
    });
    return { accountId: acc.id, spaceId: sp.id };
  });
}

/** Call in the provisioning transaction so the new space and its starter notes appear together. */
export async function seedGettingStarted(tx: Db, p: Principal) {
  const { slug, title, summary, notes, version } = GETTING_STARTED;
  const [topic] = await tx.query<{ id: string; slug: string }>(
    "insert into topics (account_id, space_id, slug, title, summary, kind) values ($1,$2,$3,$4,$5,'system') returning id, slug",
    [p.accountId, p.spaceId, slug, title, summary]);
  for (const note of notes) {
    await insertDoc(tx, p, { ...note, shape: "artifact", topic, summary: "", stance: "confirmed", metadata: { seed_version: version } });
  }
}

// ---------- bootstrap ----------

export async function bootstrap(db: Db, p: Principal) {
  const [space] = await (db.control ?? db).query("select id, name from spaces where id=$1 and account_id=$2", [p.spaceId, p.accountId]);
  if (!space) return err("not_found", "space not found");
  const [guide] = await db.query("select id, revision, title, path, body from documents where space_id=$1 and shape='guide' and status='active'", [p.spaceId]);
  const [profile] = await db.query("select id, revision, path from documents where space_id=$1 and shape='profile' and status='active'", [p.spaceId]);
  const skills = await db.query(
    "select id, title, path, summary from documents where space_id=$1 and shape='skill' and status='active' order by title limit $2",
    [p.spaceId, LIMITS.bootstrapSkills]);
  const topics = await db.query(
    `select t.id, t.title, t.slug, t.status, t.visibility, t.summary, t.parent_id, o.id as overview_id, l.id as log_id
       from topics t
       left join documents o on o.topic_id=t.id and o.shape='overview' and o.status='active'
       left join documents l on l.topic_id=t.id and l.shape='log' and l.status='active'
      where t.space_id=$1 and t.status<>'archived' order by t.updated_at desc limit $2`,
    [p.spaceId, LIMITS.bootstrapTopics]);
  const [inbox] = await db.query("select id, revision, path from documents where space_id=$1 and shape='inbox' and slug=$2", [p.spaceId, today()]);
  return { space, root_guide: guide ?? null, profile: profile ?? null, inbox_today: inbox ?? null, skills, topics };
}

// ---------- search ----------

export interface SearchInput { any?: boolean; query?: string; keywords?: string[]; shape?: string; topic_id?: string; include_archived?: boolean; limit?: number; cursor?: string }

export async function search(db: Db, p: Principal, input: SearchInput, scopeReads = false) {
  const q = (input.query ?? "").replace(/\0/g, " ").trim();
  if (input.topic_id && !isUuid(input.topic_id)) return { error: "invalid_input", message: "topic_id must be a topic UUID", results: [] };
  const read = <T>(fn: (tx: Db) => Promise<T>) => scopeReads ? scoped(db, p, fn) : fn(db);
  const limit = Math.min(Math.max(input.limit ?? LIMITS.searchDefault, 1), LIMITS.searchMax);
  const offset = Math.max(parseInt(input.cursor ?? "0", 10) || 0, 0);
  if (!Number.isSafeInteger(offset)) return { error: "invalid_input", message: "cursor must be a next_cursor from search", results: [] };
  if (q && !input.include_archived) {
    // Entry-level ranking (see retrieval.ts); results stay one per document, snippet = best matching entry/section.
    const hits = await retrieve(db, p, q, { shapes: input.shape ? [input.shape] : undefined, topicId: input.topic_id || undefined, keywords: input.keywords, scopeReads, minCoverage: input.any ? 0.3 : 0.5 });
    const best = new Map<string, Hit>();
    for (const h of hits) if (!best.has(h.document_id) && !(h.older && best.size)) best.set(h.document_id, h);
    const docs = [...best.values()];
    const page = docs.slice(offset, offset + limit);
    const topics = new Map((await read((tx) => tx.query("select id, title from topics where space_id=$1", [p.spaceId]))).map((t) => [t.id, t.title]));
    return {
      results: page.map((h) => ({
        id: h.document_id, title: h.doc_title, path: h.path, shape: h.shape, revision: h.doc_revision, updated_at: h.updated_at,
        topic: h.topic_id ? { id: h.topic_id, title: topics.get(h.topic_id) ?? h.topic_title } : null,
        snippet: `${h.entry_date ? `${h.entry_date} · ${h.kind ?? "note"} — ` : h.heading && h.heading !== h.doc_title ? `${h.heading} — ` : ""}${h.text.slice(0, 300)}${h.older ? " (older)" : ""}`,
        ...(h.entry_date ? { entry_date: h.entry_date, kind: h.kind } : {}),
        matches: hits.filter((x) => x.document_id === h.document_id).length,
      })),
      ...(docs.length > offset + limit ? { next_cursor: String(offset + limit) } : {}),
    };
  }
  const params: unknown[] = [p.spaceId];
  const where = ["d.space_id=$1"];
  if (!input.include_archived) where.push("d.status='active'");
  if (input.shape) { params.push(input.shape); where.push(`d.shape=$${params.length}`); }
  if (input.topic_id) { params.push(input.topic_id); where.push(`d.topic_id=$${params.length}`); }
  let rank = "0";
  let order = "d.updated_at desc";
  if (q) {
    params.push(q);
    const i = params.length;
    where.push(`(d.search @@ plainto_tsquery('simple', $${i}) or d.title % $${i} or $${i} <% d.body or $${i} <% d.title)`);
    rank = `ts_rank(d.search, plainto_tsquery('simple', $${i})) * 2 + similarity(d.title, $${i}) + word_similarity($${i}, d.body) * 0.5`;
    order = "rank desc, d.updated_at desc";
  }
  params.push(limit + 1, offset);
  const rows = await read((tx) => tx.query(
    `select d.id, d.title, d.path, d.shape, d.revision, d.updated_at, d.body, t.id as topic_id, t.title as topic_title, ${rank} as rank
       from documents d left join topics t on t.id=d.topic_id
      where ${where.join(" and ")} order by ${order} limit $${params.length - 1} offset $${params.length}`,
    params));
  const page = rows.slice(0, limit);
  return {
    results: page.map((r) => ({
      id: r.id, title: r.title, path: r.path, shape: r.shape, revision: r.revision, updated_at: r.updated_at,
      topic: r.topic_id ? { id: r.topic_id, title: r.topic_title } : null,
      snippet: snippet(r.body, q),
    })),
    ...(rows.length > limit ? { next_cursor: String(offset + limit) } : {}),
  };
}
export function anyTsQuery(q: string): string | null {
  const words = [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= (/^[a-z0-9]+$/.test(w) ? 4 : 3)))].slice(0, 24);
  return words.length ? words.join(" | ") : null;
}

export function snippet(body: string, q: string, len = 200): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (!q) return flat.slice(0, len);
  const lower = flat.toLowerCase();
  const hit = q.toLowerCase().split(/\s+/).map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, hit - 60);
  return (start > 0 ? "…" : "") + flat.slice(start, start + len);
}

// ---------- read ----------

export async function read(db: Db, p: Principal, input: { id: string }) {
  const unquote = (value: string) => value.trim().replace(/^[`"'“”‘’]+|[`"'“”‘’]+$/g, "").trim();
  const id = unquote(unquote(input.id).replace(/^spaces:/i, ""));
  if (id.match(ENTRY_ID_RE)?.[0] === id) {
    await ensureIndex(db, p);
    const [entry] = await db.query(
      `select c.entry_id id, c.text, to_char(c.entry_date,'YYYY-MM-DD') date, c.kind note_kind,
              c.stance, c.superseded, d.id document_id, d.revision document_revision, d.body,
              t.id topic_id, t.slug topic_slug, t.title topic_title
         from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
        where c.entry_id=$1 and c.space_id=$2 and c.account_id=$3 and d.status='active'
        order by c.document_id, c.ordinal limit 1`, [id, p.spaceId, p.accountId]);
    if (!entry) return err("not_found");
    const { body, topic_id, topic_slug, topic_title, ...note } = entry;
    const line = parseLog(body).find((line) => noteId(note.document_id, line) === id);
    const revisions = line ? await db.query<EntryRevision>(
      "select revision, body, change_kind, agent_client_id, created_at from revisions where document_id=$1 order by revision",
      [note.document_id]) : [];
    const changed = line && entryHistory(line, revisions)[0]?.version;
    return {
      ...note, kind: "entry",
      topic: topic_id ? { id: topic_id, slug: topic_slug, title: topic_title } : null,
      provenance: changed ? { agent_client_id: changed.agent_client_id, at: changed.created_at } : null,
    };
  }
  const path = id.startsWith("/");
  if (id.includes("\0") || (!path && !isUuid(id))) return err("not_found");
  const [d] = await db.query(
    `select d.*, t.id as t_id, t.title as t_title, t.slug as t_slug, t.status as t_status, t.visibility as t_visibility
       from documents d left join topics t on t.id=d.topic_id where d.${path ? "path" : "id"}=$1 and d.space_id=$2 and d.account_id=$3`,
    [id, p.spaceId, p.accountId]);
  if (!d) return err("not_found");
  const [rev] = await db.query(
    "select actor_account_id, agent_client_id, stance, change_kind, created_at from revisions where document_id=$1 and revision=$2",
    [d.id, d.revision]);
  return {
    id: d.id, title: d.title, path: d.path, shape: d.shape, slug: d.slug, status: d.status, summary: d.summary,
    revision: d.revision, created_at: d.created_at, updated_at: d.updated_at, body: d.body, metadata: d.metadata, origin: d.origin,
    topic: d.t_id ? { id: d.t_id, title: d.t_title, slug: d.t_slug, status: d.t_status, visibility: d.t_visibility } : null,
    provenance: rev ? { actor_account_id: rev.actor_account_id, agent_client_id: rev.agent_client_id, stance: rev.stance, change_kind: rev.change_kind, at: rev.created_at } : null,
  };
}

// ---------- write ----------

export interface WriteInput {
  id?: string;
  expected_revision?: number;
  stance?: string;
  shape?: string;
  slug?: string;
  path?: string;
  topic_id?: string;
  fields?: { title?: string; body?: string; summary?: string; status?: string; metadata?: Record<string, unknown> };
  append?: { at?: string; body: string };
  replace_section?: { heading: string; body: string };
  create_topic?: { title: string; slug: string; summary?: string; parent_id?: string; visibility?: string; confirm?: boolean };
  topic_update?: { status?: string; visibility?: string; summary?: string; title?: string };
  confirm_create?: boolean;
}

class CreateRejected extends Error {
  constructor(readonly result: ToolError) {
    super(result.error);
  }
}

export async function write(db: Db, p: Principal, input: WriteInput) {
  if (input.path !== undefined) return err("invalid_path", "paths are built by the server from shape/topic/slug");
  if (input.stance !== "confirmed" && input.stance !== "proposed") return err("stance_required", "stance must be 'confirmed' or 'proposed'");
  const tooBig = [input.fields?.body, input.append?.body, input.replace_section?.body].some((b) => b && Buffer.byteLength(b) > LIMITS.bodyBytes);
  if (tooBig) return err("limit", `body exceeds ${LIMITS.bodyBytes} bytes`);
  if (input.fields?.title && input.fields.title.length > LIMITS.titleChars) return err("limit", `title exceeds ${LIMITS.titleChars} characters`);
  if ((input.fields?.summary?.length ?? 0) > 1000) return err("limit", "summary exceeds 1000 characters");
  const quota = await checkQuota(db, p, { newDoc: !input.id, newTopic: !!input.create_topic });
  if (quota) return quota;
  if (input.id) return update(db, p, input as WriteInput & { id: string });
  try {
    return await db.transaction(async (tx) => {
      const result = await create(tx, p, input);
      if ("error" in result) throw new CreateRejected(result);
      return result;
    });
  } catch (error) {
    if (error instanceof CreateRejected) return error.result;
    throw error;
  }
}

async function update(db: Db, p: Principal, input: WriteInput & { id: string }) {
  if (!Number.isInteger(input.expected_revision)) return err("invalid_input", "expected_revision is required for updates");
  if (input.shape || input.slug || input.topic_id || input.create_topic) return err("invalid_input", "shape/slug/topic cannot be changed on update");
  const modes = [input.fields?.body !== undefined, !!input.append, !!input.replace_section].filter(Boolean).length;
  if (modes > 1) return err("invalid_input", "use only one of fields.body, append, replace_section");
  if (!isUuid(input.id)) return err("not_found");
  const [d] = await db.query("select * from documents where id=$1 and space_id=$2 and account_id=$3 for update", [input.id, p.spaceId, p.accountId]);
  if (!d) return err("not_found");
  if (d.revision !== input.expected_revision) return err("conflict", "document changed; re-read and reconcile", { id: d.id, current_revision: d.revision });

  const f = input.fields ?? {};
  let body: string = d.body;
  let kind = "meta";
  if (f.body !== undefined) {
    if (APPEND_ONLY_SHAPES.includes(d.shape)) return err("append_only", `${d.shape} documents are append-only; use append`);
    body = f.body; kind = "replace";
  } else if (input.append) {
    body = appendEntry(d.body, input.append.body, input.stance as Stance, input.append.at); kind = "append";
  } else if (input.replace_section) {
    if (APPEND_ONLY_SHAPES.includes(d.shape)) return err("append_only", `${d.shape} documents are append-only; use append`);
    body = replaceSection(d.body, input.replace_section.heading, input.replace_section.body); kind = "replace_section";
  }
  if (f.status !== undefined && !["active", "archived"].includes(f.status)) return err("invalid_input", "status must be active|archived");
  if (d.shape === "skill") { const e = checkSkill(body, d.slug); if (e) return e; }

  const title = f.title ?? d.title;
  const summary = d.shape === "skill" ? skillDescription(body) : f.summary ?? d.summary;
  const status = f.status ?? d.status;
  const metadata = f.metadata ?? d.metadata;
  const revision = d.revision + 1;
  await db.query(
    "update documents set title=$1, body=$2, summary=$3, status=$4, metadata=$5, revision=$6, updated_at=now() where id=$7",
    [title, body, summary, status, JSON.stringify(metadata), revision, d.id]);
  await insertRevision(db, p, d.id, { revision, title, body, summary, status, metadata, stance: input.stance as Stance, kind });
  if (d.topic_id) {
    const tu = input.topic_update ?? {};
    if (tu.status && !["active", "paused", "done", "archived"].includes(tu.status)) return err("invalid_input", "bad topic status");
    if (tu.visibility && !["private", "published"].includes(tu.visibility)) return err("invalid_input", "bad visibility");
    await db.query(
      `update topics set status=coalesce($1,status), visibility=coalesce($2,visibility), summary=coalesce($3,summary), title=coalesce($4,title), updated_at=now()
        where id=$5 and space_id=$6`,
      [tu.status ?? null, tu.visibility ?? null, tu.summary ?? (d.shape === "overview" ? f.summary ?? null : null), tu.title ?? null, d.topic_id, p.spaceId]);
  }
  return { id: d.id, path: d.path, revision, created: false };
}

/** Acquire before taking document row locks when creating a topic. */
export async function lockTopic(db: Db, p: Principal, slug: string) {
  await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [`topic:${p.spaceId}:${slug}`]);
}

async function create(db: Db, p: Principal, input: WriteInput) {
  const shape = input.shape as Shape;
  if (!shape || !CREATABLE_SHAPES.includes(shape)) return err("unknown_shape", `shape must be one of ${CREATABLE_SHAPES.join(", ")}`);
  const f = input.fields ?? {};
  let slug = input.slug ?? (shape === "inbox" ? today() : shape === "overview" || shape === "log" || shape === "profile" ? shape : undefined);
  if (!slug) return err("invalid_input", "slug is required");
  if (shape === "inbox" ? !DATE_RE.test(slug) : !SLUG_RE.test(slug) || slug.length > 80) return err("invalid_path", "slug must be lowercase words joined by '-' (inbox: YYYY-MM-DD)");
  if (shape === "overview" || shape === "log") slug = shape;

  let topic: { id: string; slug: string } | null = null;
  const topical = (TOPIC_SHAPES as readonly string[]).includes(shape);
  if (topical) {
    if (input.create_topic) {
      const ct = input.create_topic;
      if (ct.confirm !== true) return err("confirm_required", "creating a topic needs create_topic.confirm=true (explicit user signal)");
      if (!SLUG_RE.test(ct.slug ?? "")) return err("invalid_path", "create_topic.slug must be lowercase words joined by '-'");
      if (ct.visibility && !["private", "published"].includes(ct.visibility)) return err("invalid_input", "bad visibility");
      // A parent must be a topic in this space: an unchecked id could point at another tenant's topic (or fail the uuid cast).
      if (ct.parent_id && !(await db.query("select 1 from topics where id::text=$1 and space_id=$2", [ct.parent_id, p.spaceId]))[0])
        return err("invalid_input", "create_topic.parent_id must be a topic in this space");
      await lockTopic(db, p, ct.slug);
      const existingTopic = async () => {
        const [existing] = await db.query("select t.id, d.id as overview_id, d.path, d.revision from topics t left join documents d on d.topic_id=t.id and d.shape='overview' where t.space_id=$1 and t.slug=$2", [p.spaceId, ct.slug]);
        return existing && err("path_collision", "topic already exists", { topic_id: existing.id, id: existing.overview_id, path: existing.path, revision: existing.revision });
      };
      const collision = await existingTopic();
      if (collision) return collision;
      if (!input.confirm_create) {
        const cands = await db.query(
          `select d.id, t.title, d.path, d.revision from topics t join documents d on d.topic_id=t.id and d.shape='overview'
            where t.space_id=$1 and t.status<>'archived' and similarity(t.title, $2) > $3 order by similarity(t.title, $2) desc limit 5`,
          [p.spaceId, ct.title, SIMILARITY_THRESHOLD]);
        if (cands.length) return err("confirm_create", "similar topics exist; use one or retry with confirm_create=true", { candidates: cands });
      }
      const [t] = await db.query<{ id: string; slug: string }>(
        "insert into topics (account_id, space_id, title, slug, summary, parent_id, visibility) values ($1,$2,$3,$4,$5,$6,$7) on conflict (space_id, slug) do nothing returning id, slug",
        [p.accountId, p.spaceId, ct.title, ct.slug, ct.summary ?? "", ct.parent_id ?? null, ct.visibility ?? "private"]);
      // Inbox routing can also create its reserved topic through an upsert.
      if (!t) return (await existingTopic()) ?? err("path_collision", "topic already exists");
      topic = t;
      if (shape !== "overview") {
        const overview = await insertDoc(db, p, { shape: "overview", slug: "overview", title: ct.title, topic, body: `# ${ct.title}\n\n## Current state\n\n## Open questions\n`, summary: ct.summary ?? "", stance: input.stance as Stance });
        if ("error" in overview) return overview;
      }
    } else {
      if (!input.topic_id || !isUuid(input.topic_id)) return err("invalid_input", `${shape} needs topic_id (or create_topic)`);
      const [t] = await db.query<{ id: string; slug: string }>("select id, slug from topics where id=$1 and space_id=$2 and account_id=$3", [input.topic_id, p.spaceId, p.accountId]);
      if (!t) return err("not_found", "topic not found");
      topic = t;
    }
  } else if (input.topic_id || input.create_topic) {
    return err("invalid_input", `${shape} is top-level and takes no topic`);
  }

  const path = buildPath(shape, slug, topic?.slug);
  const [hit] = await db.query("select id, path, revision from documents where space_id=$1 and path=$2", [p.spaceId, path]);
  if (hit) return err("path_collision", "document already exists at this path; update it instead", { id: hit.id, path: hit.path, revision: hit.revision });

  const title = f.title ?? (shape === "inbox" ? `Inbox ${slug}` : shape === "log" ? `Log` : slug);
  if (title.length > LIMITS.titleChars) return err("limit", "title too long");
  if (SIMILAR_TITLE_CHECK.includes(shape) && !input.confirm_create) {
    const cands = await db.query(
      `select id, title, path, revision from documents where space_id=$1 and shape=$2 and status='active' and similarity(title, $3) > $4
        order by similarity(title, $3) desc limit 5`,
      [p.spaceId, shape, title, SIMILARITY_THRESHOLD]);
    if (cands.length) return err("confirm_create", "similar documents exist; update one or retry with confirm_create=true", { candidates: cands });
  }
  let body = f.body ?? (shape === "log" ? `# ${title}\n` : "");
  if (input.append) body = appendEntry(body, input.append.body, input.stance as Stance, input.append.at);
  if (shape === "skill") { const e = checkSkill(body, slug); if (e) return e; }
  const summary = shape === "skill" ? skillDescription(body) : f.summary ?? "";
  return insertDoc(db, p, { shape, slug, title, topic, body, summary, metadata: f.metadata, stance: input.stance as Stance });
}

// ---------- helpers ----------

async function insertDoc(db: Db, p: Principal, d: { shape: Shape; slug: string; title: string; body: string; summary: string; stance: Stance; topic?: { id: string; slug: string } | null; metadata?: Record<string, unknown> }) {
  const path = buildPath(d.shape, d.slug, d.topic?.slug);
  const metadata = d.metadata ?? {};
  const [row] = await db.query<{ id: string }>(
    `insert into documents (account_id, space_id, topic_id, shape, title, slug, path, body, summary, metadata)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (space_id, path) do nothing returning id`,
    [p.accountId, p.spaceId, d.topic?.id ?? null, d.shape, d.title, d.slug, path, d.body, d.summary, JSON.stringify(metadata)]);
  if (!row) {
    const [existing] = await db.query("select id, path, revision from documents where space_id=$1 and path=$2", [p.spaceId, path]);
    return err("path_collision", "document already exists at this path; update it instead", existing);
  }
  await insertRevision(db, p, row.id, { revision: 1, title: d.title, body: d.body, summary: d.summary, status: "active", metadata, stance: d.stance, kind: "create" });
  return { id: row.id, path, revision: 1, created: true, ...(d.topic ? { topic_id: d.topic.id } : {}) };
}

async function insertRevision(db: Db, p: Principal, docId: string, r: { revision: number; title: string; body: string; summary: string; status: string; metadata: unknown; stance: Stance; kind: string }) {
  await db.query(
    `insert into revisions (document_id, account_id, space_id, revision, title, body, summary, status, metadata, actor_account_id, agent_client_id, stance, change_kind)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [docId, p.accountId, p.spaceId, r.revision, r.title, r.body, r.summary, r.status, JSON.stringify(r.metadata ?? {}), p.actorAccountId, p.agentClientId, r.stance, r.kind]);
}

export function appendEntry(body: string, entry: string, stance: Stance, at?: string): string {
  const stamp = at && !isNaN(Date.parse(at)) ? at : new Date().toISOString().slice(0, 16).replace("T", " ") + "Z";
  return `${body.replace(/\s+$/, "")}\n\n### ${stamp} · ${stance}\n\n${entry.trim()}\n`;
}

function sectionBounds(lines: string[], heading: string) {
  const name = heading.replace(/^#+\s*/, "").trim().toLowerCase();
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim().toLowerCase() === name);
  if (start < 0) return null;
  const level = lines[start].match(/^#+/)![0].length;
  const end = lines.findIndex((line, index) => index > start && /^(#{1,6})\s/.test(line) && line.match(/^#+/)![0].length <= level);
  return { start, end: end < 0 ? lines.length : end };
}

export function readSection(body: string, heading: string): string {
  const lines = body.split("\n");
  const bounds = sectionBounds(lines, heading);
  return bounds ? lines.slice(bounds.start + 1, bounds.end).join("\n").trim() : "";
}

/** Replace the content under `heading` up to the next heading of the same or higher level; append the section if absent. */
export function replaceSection(body: string, heading: string, content: string): string {
  const lines = body.split("\n");
  const bounds = sectionBounds(lines, heading);
  if (!bounds) return `${body.replace(/\s+$/, "")}\n\n## ${heading.replace(/^#+\s*/, "").trim()}\n\n${content.trim()}\n`;
  return [...lines.slice(0, bounds.start + 1), "", content.trim(), "", ...lines.slice(bounds.end)].join("\n");
}

function frontmatter(body: string): Record<string, string> | null {
  const m = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return null;
  const out: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

export function skillDescription(body: string): string {
  return frontmatter(body)?.description ?? "";
}

/** Agent Skills SKILL.md: YAML frontmatter with name (== directory slug) and description. */
function checkSkill(body: string, slug: string): ToolError | null {
  const fm = frontmatter(body);
  if (!fm || !fm.name || !fm.description) return err("invalid_skill", "skill body must start with SKILL.md frontmatter containing name and description");
  if (fm.name !== slug) return err("invalid_skill", `frontmatter name must equal slug '${slug}'`);
  return null;
}

export const isUuid = (s: unknown) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

// ---------- quotas ----------

/** Returns a `quota_exceeded` error when the space is over its storage, document or topic quota. */
export async function checkQuota(db: Db, p: Principal, o: { newDoc?: boolean; newTopic?: boolean } = {}): Promise<ToolError | null> {
  const [q] = await db.query(
    `select ${db.control ? "coalesce(sum(octet_length(body)),0)" : "bytes_used"}::bigint as bytes,
            ${o.newDoc ? "(select count(*) from documents where space_id=$1)" : "0"}::int as docs,
            ${o.newTopic ? "(select count(*) from topics where space_id=$1)" : "0"}::int as topics
       ${db.control ? "from revisions where space_id=$1" : "from spaces where id=$1"}`, [p.spaceId]);
  if (!q) return null;
  if (Number(q.bytes) >= QUOTAS.spaceBytes)
    return err("quota_exceeded", `This space is full (${Math.round(QUOTAS.spaceBytes / 1e6)} MB of history). Ask the user to delete old topics or export and prune in the Spaces web app.`);
  if (o.newDoc && q.docs >= QUOTAS.documents) return err("quota_exceeded", `This space has reached ${QUOTAS.documents} documents (the current limit).`);
  if (o.newTopic && q.topics >= QUOTAS.topics) return err("quota_exceeded", `This space has reached ${QUOTAS.topics} topics (the current limit).`);
  return null;
}

// ---------- export ----------

/** Markdown export: { path -> file content } with frontmatter for id, revision, stance, topic. */
export async function exportSpace(db: Db, p: Principal): Promise<Record<string, string>> {
  const rows = await db.query(
    `select d.id, d.path, d.shape, d.title, d.status, d.revision, d.body, d.updated_at, r.stance, t.slug as topic_slug, t.status as topic_status, t.visibility
       from documents d join revisions r on r.document_id=d.id and r.revision=d.revision left join topics t on t.id=d.topic_id
      where d.space_id=$1 and d.account_id=$2 order by d.path`, [p.spaceId, p.accountId]);
  const files: Record<string, string> = {};
  for (const r of rows) {
    const meta: Record<string, unknown> = { id: r.id, title: r.title, shape: r.shape, status: r.status, revision: r.revision, stance: r.stance, updated_at: new Date(r.updated_at).toISOString() };
    if (r.topic_slug) Object.assign(meta, { topic: r.topic_slug, topic_status: r.topic_status, visibility: r.visibility });
    const fileMeta = Object.entries(meta).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n");
    const path = r.path.endsWith(".md") ? r.path : `${r.path}.md`;
    // Skills keep their own SKILL.md frontmatter intact; Spaces metadata goes in a sidecar.
    if (r.shape === "skill") { files[path] = r.body; files[path.replace(/SKILL\.md$/, ".spaces.yml")] = fileMeta + "\n"; }
    else files[path] = `---\n${fileMeta}\n---\n\n${r.body}`;
  }
  return files;
}

export async function seedBasics(stx: Db, p: Principal) {
  await insertDoc(stx, p, { shape: "guide", slug: "guide", title: "Root guide", body: ROOT_GUIDE, summary: "How agents use this space", stance: "confirmed" });
  await insertDoc(stx, p, { shape: "profile", slug: "profile", title: "Profile", body: "# Profile\n\n## Preferences\n\n## Working style\n\n## Constraints\n", summary: "User preferences, working style, constraints", stance: "confirmed" });
  await insertDoc(stx, p, { shape: "skill", slug: "maintaining-context", title: "maintaining-context", body: MAINTAIN_SKILL, summary: skillDescription(MAINTAIN_SKILL), stance: "confirmed" });
}
