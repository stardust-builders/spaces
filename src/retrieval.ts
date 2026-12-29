import type { Db } from "./db.js";
import { scoped } from "./scope.js";
import { createHash } from "node:crypto";
import { embedder, embeddingSetting } from "./embed.js";

/**
 * v0.3 retrieval: documents are split into entry-level chunks (one log/profile bullet = one chunk; overview and
 * artifact sections = chunks), kept in a derived `chunks` table that is rebuilt whenever a document's
 * revision moves. Ranking is BM25 over a Hebrew/English-aware tokenizer (prefix letters, light stemming, typo
 * tolerance), optionally fused with embeddings, then weighted by recency/kind with supersede handling.
 */

export interface Scope { accountId: string; spaceId: string }

// ---------- tokenizer ----------

const STOP = new Set(("a an and are as at be been but by can could did do does doing for from had has have how i if in into is it its " +
  "just me my mine more most no not now of on or our ours out over should so some such than that the their them then there these they this " +
  "those to too under up us very was we were what when where which while who whom why will with would you your yours about after again all also " +
  "any because before being below between both down during each few further here him his her hers itself let's off once only other own same she " +
  "he through until via get got tell remind know need want like please help thing things best "
  + "של את על עם זה זו זאת הוא היא הם הן אני אנחנו אתה את אתם מה מי איך למה מתי איפה כמה יש אין לא כן גם או אבל כי אם רק כבר עוד מאוד היה היו יהיה " +
  "לי לך לו לה לנו להם שלי שלך שלו שלה שלנו שלהם אצל כל ממש תזכיר תגיד בבקשה").split(/\s+/));
const HE_PREFIX_CHARS = "והבלמשכ";

function stem(w: string): string {
  if (/[\u0590-\u05FF]/.test(w)) return w.replace(/[ךםןףץ]$/, (c) => ({ "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" } as any)[c]);
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && /(ing|ed)$/.test(w)) return w.replace(/(ing|ed)$/, "");
  if (w.length > 4 && w.endsWith("es") && /(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  if (w.length > 3 && w.endsWith("'s")) return w.slice(0, -2);
  return w;
}

/**
 * Significant terms grouped per source word (lowercased, stemmed). A Hebrew word also yields its forms with a
 * one- and a two-letter prefix stripped (ו/ה/ב/ל/מ/ש/כ): "השיפוץ" → השיפוצ, שיפוצ, יפוצ — the one-letter form
 * matters when the second letter belongs to the root (ש in שיפוץ). Variants of one word count as one query term.
 */
export function termGroups(s: string): string[][] {
  const out: string[][] = [];
  for (const raw of s.toLowerCase().replace(/['’]s\b/g, "").split(/[^\p{L}\p{N}]+/u)) {
    if (!raw || STOP.has(raw)) continue;
    if (/^\d+$/.test(raw)) { if (raw.length >= 2) out.push([raw]); continue; }
    if (raw.length < 2) continue;
    const g = [stem(raw)];
    for (let k = 1; k <= 2; k++) {
      const rest = raw.slice(k);
      if (!HE_PREFIX_CHARS.includes(raw[k - 1]) || !/^[\u0590-\u05FF]{3,}$/.test(rest)) break;
      const s2 = stem(rest);
      if (!STOP.has(rest) && !g.includes(s2)) g.push(s2);
    }
    out.push(g);
  }
  return out;
}

/** Significant terms (lowercased, stemmed). Hebrew words also yield their prefix-stripped forms. */
export function terms(s: string): string[] {
  return termGroups(s).flat();
}

const trigrams = (w: string) => { const p = `  ${w} `; const g = new Set<string>(); for (let i = 0; i < p.length - 2; i++) g.add(p.slice(i, i + 3)); return g; };
function trigramSim(a: string, b: string): number {
  const A = trigrams(a), B = trigrams(b); let n = 0; for (const g of A) if (B.has(g)) n++; return n / (A.size + B.size - n);
}

// ---------- chunking ----------

export interface Chunk { ordinal: number; heading: string | null; kind: string | null; stance: string | null; entry_date: string | null; superseded: boolean; text: string; keywords?: string | null; isEntry?: boolean; also?: string[] }
const ENTRY = /^- (\d{4}-\d{2}-\d{2}) · (\w+) · (\w+) — (.*)$/;
export const SUPERSEDED = /\s*\(superseded(?: \d{4}-\d{2}-\d{2})?\)\s*$/;
const TEMPLATE_HEADINGS = new Set(["current state", "open questions", "preferences", "working style", "constraints", "remembered"]);

function validEntryDate(date: string): string | null {
  const parsed = new Date(date);
  return !date.startsWith("0000") && Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date ? date : null;
}

export function chunkDocument(shape: string, title: string, body: string): Chunk[] {
  const out: Chunk[] = [];
  const push = (c: Omit<Chunk, "ordinal">) => { if (c.text.trim()) out.push({ ...c, ordinal: out.length }); };
  let heading: string | null = null;
  let para: string[] = [];
  let entryStamp: { date: string | null; stance: string } | null = null;
  const flush = () => {
    const text = para.join(" ").replace(/\s+/g, " ").trim(); para = [];
    if (!text) return;
    for (let i = 0; i < text.length; i += 800)
      push({ heading: heading ?? title, kind: null, stance: entryStamp?.stance ?? null, entry_date: entryStamp?.date ?? null, superseded: false, text: text.slice(i, i + 800) });
  };
  for (const line of body.split("\n")) {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      if (h[1].length === 1) { heading = null; continue; }
      const st = h[2].match(/^(\d{4}-\d{2}-\d{2})[^·]*·\s*(\w+)/); // inbox/appendEntry stamps: "### 2026-01-02 10:00Z · proposed"
      entryStamp = st ? { date: validEntryDate(st[1]), stance: st[2] } : null;
      heading = st ? heading : h[2].trim();
      continue;
    }
    const e = line.match(ENTRY);
    if (e) {
      flush();
      const superseded = SUPERSEDED.test(e[4]);
      const { text, keywords, also } = splitEntry(e[4].replace(SUPERSEDED, "").trim());
      push({ heading, kind: e[3], stance: e[2], entry_date: validEntryDate(e[1]), superseded, text, keywords, also, isEntry: ["log", "inbox", "profile"].includes(shape) });
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) && (shape === "profile" || shape === "overview")) {
      flush();
      push({ heading, kind: shape === "profile" ? "profile" : null, stance: null, entry_date: null, superseded: SUPERSEDED.test(line), text: line.replace(/^\s*[-*]\s+/, "").replace(SUPERSEDED, "").trim() });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    para.push(line.trim());
  }
  flush();
  // An overview section that only repeats its heading/template is noise.
  return out.filter((c) => !(c.heading && TEMPLATE_HEADINGS.has(c.heading.toLowerCase()) && !c.text.trim()));
}

/** Entry lines may end with " (keywords: a, b)" — search-only terms (synonyms, translations) the agent supplied. */
export const KW_RE = /\s*\(keywords: ([^)]*)\)\s*$/;
export function splitKeywords(t: string): { text: string; keywords: string | null } {
  const m = t.match(KW_RE);
  return m ? { text: t.replace(KW_RE, "").trim(), keywords: m[1] } : { text: t, keywords: null };
}

/** Entry lines may also carry " (also: slug-a, slug-b)" before the keywords: other topics the note is about. */
export const ALSO_RE = /\s*\(also: ([\p{Ll}\p{Lo}\p{Nd}, -]+)\)\s*$/u;
export function splitEntry(t: string): { text: string; keywords: string | null; also: string[] } {
  const k = splitKeywords(t);
  const m = k.text.match(ALSO_RE);
  if (!m) return { ...k, also: [] };
  return { text: k.text.replace(ALSO_RE, "").trim(), keywords: k.keywords, also: m[1].split(",").map((s) => s.trim()).filter(Boolean) };
}

// ---------- index maintenance ----------

const embeddingsEnabled = () => (embeddingSetting("EMBEDDINGS") ?? "none") !== "none";
const embeddingCooldowns = new Map<string, number>();
const scopeKey = (s: Scope) => `${s.accountId}:${s.spaceId}`;
const canEmbed = (key: string) => embeddingsEnabled() && Date.now() >= (embeddingCooldowns.get(key) ?? 0);

/** Index a write inside its transaction, preserving the document revision if indexing fails. */
export async function indexAfterWrite(db: Db, s: Scope, documentIds: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("savepoint inline_index");
    try {
      await rebuildIndex(tx, s, documentIds);
    } catch {
      await tx.query("rollback to savepoint inline_index");
    }
    await tx.query("release savepoint inline_index");
  });
}

interface IndexDocument {
  id: string; topic_id: string | null; shape: string; title: string; summary: string | null;
  body: string; status: string; revision: number;
}

// Old indexes can predate entry IDs. A pending vector alone does not make a lexical index stale.
const staleIndex = `(d.indexed_revision is distinct from d.revision or (
  not d.entry_indexed and exists (select 1 from chunks legacy where legacy.space_id=d.space_id and legacy.document_id=d.id
    and legacy.entry_id is null and legacy.kind is not null and legacy.stance is not null
    and legacy.shape in ('log','inbox','profile'))))`;

function documentChunks(d: IndexDocument): Chunk[] {
  if (d.status !== "active" || d.shape === "guide") return [];
  const chunks = chunkDocument(d.shape, d.title, d.body);
  if (!chunks.length && d.shape !== "log")
    chunks.push({ ordinal: 0, heading: d.title, kind: null, stance: null, entry_date: null, superseded: false, text: d.summary || d.title });
  return chunks;
}

async function topicSlugs(db: Db, s: Scope) {
  return new Map((await db.query<{ slug: string; id: string }>(
    "select slug, id from topics where space_id=$1 and status<>'archived'", [s.spaceId])).map((t) => [t.slug, t.id]));
}

async function rebuildIndex(db: Db, s: Scope, documentIds?: string[]): Promise<number> {
  const stale = await db.query<IndexDocument & { indexed_title: string | null }>(
    `select d.id, d.topic_id, d.shape, d.title, d.summary, d.body, d.status, d.revision,
            (select r.title from revisions r where r.document_id=d.id and r.revision=d.indexed_revision) indexed_title
       from documents d
     where d.space_id=$1 and d.account_id=$2 and ($3::uuid[] is null or d.id=any($3::uuid[]))
       and ${staleIndex}
     order by d.id for no key update skip locked`, [s.spaceId, s.accountId, documentIds ?? null]);
  const slugIds = stale.length ? await topicSlugs(db, s) : new Map<string, string>();
  for (const d of stale) {
    const cs = documentChunks(d);
    await db.query("delete from chunks where document_id=$1 and ordinal >= $2", [d.id, cs.length]);
    // Replace lexical rows atomically. Reuse a passage vector only when its exact provider input
    // (heading or title, text and keywords) is unchanged. New row IDs protect in-flight embeddings.
    for (let k = 0; k < cs.length; k += 400) {
      const rows = cs.slice(k, k + 400).map(c => ({
        ...c,
        entry_id: c.isEntry ? entryId({ document_id: d.id, entry_date: c.entry_date, text: c.text }) : null,
        also_topic_ids: c.also?.length ? c.also.map(slug => slugIds.get(slug)).filter(id => id && id !== d.topic_id) : null,
      }));
      await db.query(
        `with old as (
           delete from chunks where document_id=$1 and ordinal >= $2 and ordinal < $3
           returning ordinal, heading, text, keywords, embedding
         )
         insert into chunks (account_id, space_id, document_id, topic_id, shape, ordinal, heading, kind, stance,
                             entry_date, superseded, text, keywords, entry_id, also_topic_ids, embedding)
         select $4, $5, $1, $6, $7, c.ordinal, c.heading, c.kind, c.stance, c.entry_date, c.superseded,
                c.text, c.keywords, c.entry_id, c.also_topic_ids, old.embedding
           from jsonb_to_recordset($8::jsonb) c(ordinal int, heading text, kind text, stance text, entry_date date,
                superseded boolean, text text, keywords text, entry_id text, also_topic_ids uuid[])
           left join old on old.ordinal=c.ordinal and old.text=c.text and old.keywords is not distinct from c.keywords
                and coalesce(old.heading, $9::text)=coalesce(c.heading, $10::text)
                and $9::text is not null`,
        [d.id, k, k + rows.length, s.accountId, s.spaceId, d.topic_id, d.shape, JSON.stringify(rows), d.indexed_title, d.title]);
    }
    await db.query(
      `update documents set indexed_revision=$1, entry_indexed=($2::boolean or not exists (
        select 1 from chunks where document_id=$3 and embedding is null)) where id=$3`,
      [d.revision, !embeddingsEnabled(), d.id]);
  }
  return stale.length;
}

async function prepareIndex(db: Db, s: Scope, documentIds?: string[], scopeReads = false) {
  const read = <T>(fn: (tx: Db) => Promise<T>) => scopeReads ? scoped(db, s, fn) : fn(db);
  const transaction = <T>(fn: (tx: Db) => Promise<T>) => scopeReads ? scoped(db, s, fn) : db.transaction(fn);
  const key = scopeKey(s);
  const pending = canEmbed(key) ? await read((tx) => tx.query<{ id: string; document_id: string; input: string }>(
    `select c.id::text, c.document_id,
            coalesce(c.heading, d.title) || ': ' || c.text || coalesce(' (' || nullif(c.keywords, '') || ')', '') input
       from documents d join chunks c on c.document_id=d.id
      where d.space_id=$1 and d.account_id=$2 and ($3::uuid[] is null or d.id=any($3::uuid[]))
        and d.indexed_revision=d.revision and not d.entry_indexed and c.embedding is null and not ${staleIndex}
      order by d.id, c.id limit 256`, [s.spaceId, s.accountId, documentIds ?? null])) : [];
  const vectors = pending.length ? await embedTexts(key, pending.map((c) => c.input), "passage") : null;
  return () => transaction(async (tx) => {
    const refreshed = await rebuildIndex(tx, s, documentIds);
    if (!vectors) return refreshed;
    // Chunk IDs change on rebuild, so a concurrent edit cannot receive vectors from an older snapshot.
    const docs = await tx.query<{ id: string }>(
      `select id from documents where id=any($1::uuid[]) and indexed_revision=revision and not entry_indexed
       order by id for no key update skip locked`, [[...new Set(pending.map((c) => c.document_id))]]);
    const ids = docs.map((d) => d.id);
    await tx.query(
      `with available as (
         select id from chunks where id=any($1::bigint[]) and document_id=any($2::uuid[])
           and embedding is null order by id for update skip locked
       )
       update chunks c set embedding=array(select jsonb_array_elements_text(v.embedding)::real)
       from available a join jsonb_to_recordset($3::jsonb) v(id bigint, embedding jsonb) on v.id=a.id
       where c.id=a.id and c.embedding is null`,
      [pending.map((c) => c.id), ids, JSON.stringify(pending.map((c, i) => ({ id: c.id, embedding: vectors[i] })))]);
    await tx.query(
      `update documents d set entry_indexed=true where d.id=any($1::uuid[])
        and not exists (select 1 from chunks c where c.space_id=d.space_id and c.document_id=d.id and c.embedding is null)`, [ids]);
    return refreshed;
  });
}

/** Embed a snapshot of pending chunks before taking any index-maintenance locks. */
export async function ensureIndex(db: Db, s: Scope, documentIds?: string[]): Promise<number> {
  const apply = await prepareIndex(db, s, documentIds);
  return apply();
}

async function embedTexts(key: string, texts: string[], role: "query" | "passage"): Promise<number[][] | null> {
  if (!canEmbed(key)) return null;
  try {
    const e = await embedder();
    const vectors = await e?.embed(texts, role);
    const dimensions = vectors?.[0]?.length;
    if (dimensions && vectors.length === texts.length && vectors.every((vector) =>
      Array.isArray(vector) && vector.length === dimensions && vector.every((n) => Number.isFinite(n) && Number.isFinite(Math.fround(n))))) return vectors.map((vector) => vector.map(Math.fround));
  } catch {
    // Keep lexical search available during provider failures.
  }
  const now = Date.now();
  for (const [scope, until] of embeddingCooldowns) {
    if (until <= now) embeddingCooldowns.delete(scope);
  }
  embeddingCooldowns.set(key, now + 30_000);
  return null;
}

// ---------- ranking ----------

export interface Hit {
  id: string; document_id: string; doc_title: string; path: string; shape: string; doc_revision: number; updated_at: string;
  topic_id: string | null; topic_slug: string | null; topic_title: string | null;
  entry_id?: string | null; ordinal?: number; heading: string | null; kind: string | null; stance: string | null; entry_date: string | null; superseded: boolean; text: string; keywords?: string | null;
  score: number; coverage: number; older?: string; embedding?: number[] | null;
}

export interface RetrieveOpts { keywords?: string[]; /** get_context's long agent queries: a distinctive name qualifies a note on its own, and minCoverage is relative
 *  to the best match when even that falls short (extra words dilute coverage more as a space grows). */ lenient?: boolean; limit?: number; shapes?: string[]; topicId?: string; includeArchived?: boolean; minCoverage?: number; includeSystem?: boolean; lexicalOnly?: boolean; indexAlreadyRefreshed?: boolean; entryIds?: string[]; scopeReads?: boolean }

const HALF_LIFE_DAYS = 365;
// Read per call so an eval can sweep them without a restart (see withEmbeddingSettings).
const semBand = () => Number(embeddingSetting("EMBEDDINGS_BAND") ?? 0.06), semFloor = () => Number(embeddingSetting("EMBEDDINGS_FLOOR") ?? 0.84);
const absentWeight = () => Number(process.env.RETRIEVAL_ABSENT_W ?? 0.2);
const KIND_W: Record<string, number> = { decision: 1.1, preference: 1.1, fact: 1.05, result: 1, note: 0.95, profile: 1.1 };

export async function loadChunks(db: Db, s: Scope, o: RetrieveOpts): Promise<Hit[]> {
  const where = ["d.space_id=$1", "d.status='active'"];
  const params: unknown[] = [s.spaceId];
  if (o.shapes?.length) { params.push(o.shapes); where.push(`d.shape = any($${params.length})`); }
  if (!o.includeSystem && !o.topicId) where.push("t.kind is distinct from 'system'");
  if (!o.topicId && !o.includeArchived) where.push("t.status is distinct from 'archived'");
  const docWhere = where.join(" and ");
  const docParams = [...params];
  if (o.topicId) { params.push(o.topicId); where.push(`(c.topic_id=$${params.length} or $${params.length}::uuid = any(c.also_topic_ids))`); }
  if (o.entryIds) { params.push(o.entryIds); where.push(`c.entry_id = any($${params.length}::text[])`); }
  const chunks = await db.query<Hit>(
    `select c.id::text, c.document_id, d.title doc_title, d.path, c.shape, d.revision doc_revision, d.updated_at, c.topic_id, t.slug topic_slug, t.title topic_title,
            c.ordinal, c.entry_id, c.heading, c.kind, c.stance, to_char(c.entry_date,'YYYY-MM-DD') entry_date, c.superseded, c.text, c.keywords, c.embedding, 0 score, 0 coverage
       from chunks c join documents d on d.id=c.document_id left join topics t on t.id=c.topic_id
      where ${where.join(" and ")} and not ${staleIndex} order by c.document_id, c.ordinal limit 20000`, params);

  // Writers can consult current document text without locking unrelated documents or calling the provider.
  // Reads also use this fallback when a concurrent writer holds a stale document's lock.
  const stale = await db.query<IndexDocument & { path: string; updated_at: string; topic_slug: string | null; topic_title: string | null }>(
    `select d.id, d.topic_id, d.shape, d.title, d.summary, d.body, d.status, d.revision, d.path, d.updated_at,
            t.slug topic_slug, t.title topic_title
       from documents d left join topics t on t.id=d.topic_id where ${docWhere} and ${staleIndex} order by d.id`,
    docParams);
  if (!stale.length) return chunks;
  const slugs = o.topicId ? await topicSlugs(db, s) : null;
  const live = stale.flatMap((d) => documentChunks(d)
    .filter((c) => !o.topicId || d.topic_id === o.topicId || c.also?.some((slug) => slugs?.get(slug) === o.topicId))
    .map((c): Hit => ({
      ...c, id: `${d.id}:${c.ordinal}`, document_id: d.id, doc_title: d.title, path: d.path, shape: d.shape,
      doc_revision: d.revision, updated_at: d.updated_at, topic_id: d.topic_id, topic_slug: d.topic_slug, topic_title: d.topic_title,
      entry_id: c.isEntry ? entryId({ document_id: d.id, entry_date: c.entry_date, text: c.text }) : null,
      score: 0, coverage: 0,
    })).filter((h) => !o.entryIds || (h.entry_id && o.entryIds.includes(h.entry_id))));
  return chunks.concat(live).sort((a, b) => a.document_id.localeCompare(b.document_id) || a.ordinal! - b.ordinal!).slice(0, 20000);
}

/** BM25 (+ optional embedding RRF) over chunks; returns hits sorted by score with version chaining applied. */
export async function retrieve(db: Db, s: Scope, query: string, o: RetrieveOpts = {}): Promise<Hit[]> {
  const includeSystem = o.includeSystem ?? /\b(?:spaces|getting[ -]started)\b/i.test([query, ...(o.keywords ?? [])].join(" "));
  const apply = o.lexicalOnly || o.indexAlreadyRefreshed ? null : await prepareIndex(db, s, undefined, o.scopeReads);
  // A failed passage embedding sets the cooldown before query embedding is attempted.
  // Follow-up lookups in the same context can use cached query vectors while index locks are held.
  const vector = o.lexicalOnly ? null : await queryVector(scopeKey(s), query, o.keywords, !o.indexAlreadyRefreshed);
  await apply?.();
  const load = (tx: Db) => loadChunks(tx, s, { ...o, includeSystem });
  const chunks = await (o.scopeReads ? scoped(db, s, load) : load(db));
  return rank(chunks, query, o, vector);
}

const queryCache = new Map<string, Promise<number[] | null>>();
/** One embedding per distinct query in a space (get_context retrieves the same task several times). */
async function queryVector(key: string, q: string, kw: string[] | undefined, allowRequest: boolean): Promise<number[] | null> {
  if (!canEmbed(key)) return null;
  const text = [q, ...(kw ?? [])].join(" ");
  const cacheKey = JSON.stringify([key, text]);
  let v = queryCache.get(cacheKey);
  if (!v && allowRequest) {
    v = embedTexts(key, [text], "query").then((vectors) => {
      if (!vectors) queryCache.delete(cacheKey);
      return vectors?.[0] ?? null;
    });
    queryCache.set(cacheKey, v);
    if (queryCache.size > 200) queryCache.delete(queryCache.keys().next().value!);
  }
  return v ?? null;
}

/** Generic words in a topic name: they don't name the subject ("Weekend plans", "Side project app"). */
export const GENERIC_NAME = new Set(["app", "project", "projects", "plan", "plans", "planning", "note", "notes", "misc", "stuff", "general", "other", "list", "ideas", "idea", "things", "info"].flatMap((w) => terms(w)));

/** Terms of capitalised words (likely names) in a query, skipping its first word, plus capitalised keywords. */
export function nameTerms(query: string, keywords: string[] = []): string[] {
  const words = (s: string, skipFirst: boolean) => [...s.matchAll(/[\p{Lu}][\p{L}\d'’-]*/gu)].filter((m) => !(skipFirst && m.index === s.search(/\p{L}/u))).map((m) => m[0]);
  return [...new Set([...words(query, true), ...keywords.flatMap((k) => words(k, false))].flatMap((w) => terms(w)))];
}

export function rank(chunks: Hit[], query: string, o: RetrieveOpts, qvec: number[] | null): Hit[] {
  // Query terms grouped per source word (Hebrew prefix variants of one word form one group, scored once).
  const qGroups = [...new Map([...termGroups(query), ...(o.keywords ?? []).flatMap((k) => termGroups(k))].map((g) => [g.join(" "), g])).values()];
  const qTerms = [...new Set(qGroups.flat())];
  if (!qTerms.length && !qvec) return [];
  // A topic title's generic words ("Weekend plans", "Book notes") would match every note in the topic.
  const docs = chunks.map((c) => [...terms(c.topic_title ?? "").filter((w) => !GENERIC_NAME.has(w)), ...terms(`${c.heading ?? ""} ${c.text} ${c.keywords ?? ""}`)]);
  const N = docs.length || 1;
  const avg = docs.reduce((s, d) => s + d.length, 0) / N || 1;
  const vocab = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) vocab.set(w, (vocab.get(w) ?? 0) + 1);
  // Expand each query term to the vocabulary terms it should match: exact, prefix (>=4 chars), typo (trigram).
  const expand = new Map<string, { w: string; weight: number }[]>();
  for (const q of qTerms) {
    const m: { w: string; weight: number }[] = [];
    for (const w of vocab.keys()) {
      if (w === q) m.push({ w, weight: 1 });
      else if (q.length >= 4 && w.length > q.length && w.startsWith(q)) m.push({ w, weight: 0.8 });
      else if (w.length >= 4 && q.length > w.length && q.startsWith(w)) m.push({ w, weight: 0.7 });
      else if (q.length >= 5 && w.length >= 5 && Math.abs(q.length - w.length) <= 2 && trigramSim(q, w) >= 0.5) m.push({ w, weight: 0.6 });
    }
    expand.set(q, m);
  }
  const idf = (w: string) => { const n = vocab.get(w) ?? 0; return Math.log(1 + (N - n + 0.5) / (n + 0.5)); };
  const qIdf = new Map(qTerms.map((q) => [q, Math.max(...(expand.get(q)!.map((x) => idf(x.w))), Math.log(1 + N))]));
  const gIdf = qGroups.map((g) => Math.max(...g.map((q) => qIdf.get(q)!)));
  // Coverage = share of the query a chunk matches. A query word that appears nowhere in the space (an agent's
  // "suggest", "shipping", or a keyword translation the space doesn't use) can't be matched by any chunk, so it
  // only counts lightly; otherwise long agent tasks with many keywords push every real match below minCoverage.
  const absentW = absentWeight();
  const gWeight = qGroups.map((g, gi) => (g.some((q) => expand.get(q)!.length) ? gIdf[gi] : gIdf[gi] * absentW));
  const totalIdf = gWeight.reduce((a, b) => a + b, 0) || 1;
  // A distinctive name in the request ("Split", "Maya", "Ritma": capitalised, not the task's first word, and in at
  // most 30% of chunks) is enough on its own: generic words around it ("outline", "board presentation") must not
  // push the notes about that name below minCoverage.
  const entities = new Set(!o.lenient ? [] : nameTerms(query, o.keywords).filter((q) => { const n = vocab.get(q) ?? 0; return n > 0 && n <= Math.max(2, N * 0.3); }));
  const now = Date.now();
  const scored = chunks.map((c, i) => {
    const tf = new Map<string, number>(); for (const w of docs[i]) tf.set(w, (tf.get(w) ?? 0) + 1);
    let bm = 0, covered = 0;
    qGroups.forEach((g, gi) => {
      let best = 0, match = 0;
      for (const q of g) for (const { w, weight } of expand.get(q)!) {
        const f = tf.get(w); if (!f) continue;
        best = Math.max(best, weight * idf(w) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * docs[i].length / avg)));
        match = Math.max(match, weight);
      }
      // A fuzzy (prefix/typo) match only partly covers the query word.
      if (best > 0) { bm += best; covered += gIdf[gi] * (match >= 0.8 ? 1 : match); }
    });
    const named = entities.size > 0 && [...entities].some((q) => tf.has(q));
    return { c, bm, coverage: covered / totalIdf, named, cos: qvec && c.embedding?.length === qvec.length ? dot(qvec, c.embedding) : null };
  });
  // Fuse lexical and semantic ranks (RRF) when embeddings are available; otherwise BM25 alone.
  const fused = new Map<(typeof scored)[number], { f: number; sem: boolean }>();
  scored.filter((x) => x.bm > 0).sort((a, b) => b.bm - a.bm).forEach((x, r) => fused.set(x, { f: 1 / (20 + r), sem: false }));
  if (qvec) {
    const sem = scored.filter((x) => x.cos !== null).sort((a, b) => b.cos! - a.cos!);
    const top = sem[0]?.cos ?? 0;
    sem.slice(0, 12).forEach((x, r) => {
      if (x.cos! < top - semBand() || x.cos! < semFloor()) return;
      const cur = fused.get(x); fused.set(x, { f: (cur?.f ?? 0) + 1 / (20 + r), sem: true });
    });
  }
  let minCov = o.minCoverage ?? 0.3;
  if (o.lenient && minCov > 0) {
    const best = Math.max(0, ...scored.filter((x) => x.bm > 0).map((x) => x.coverage));
    if (best < minCov) minCov = Math.max(0.15, best * 0.85);
  }
  const hits: Hit[] = [];
  for (const [x, { f, sem }] of fused) {
    if (x.coverage < minCov && !sem && !x.named) continue;
    const c = x.c;
    const age = c.entry_date ? (now - Date.parse(c.entry_date)) / 864e5 : 0;
    const recency = c.entry_date ? 0.75 + 0.25 * Math.pow(0.5, Math.max(age, 0) / HALF_LIFE_DAYS) : 1;
    const w = (KIND_W[c.kind ?? ""] ?? 1) * recency * (c.superseded ? 0.35 : 1) * (0.6 + 0.4 * Math.max(x.coverage, sem ? 0.5 : 0));
    hits.push({ ...c, embedding: undefined, score: f * w * 100, coverage: x.coverage });
  }
  hits.sort((a, b) => b.score - a.score);
  return chainVersions(hits, chunks);
}

const dot = (a: number[], b: number[]) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// ---------- versions / supersede ----------

export const CHANGE_WORDS = /\b(switched|switch|moved|changed|now|no longer|instead|replaced|updated|updates?|revised|new|cancel(l)?ed|postponed|pushed|overruled|decided against|raised|lowered|increased|reduced|cut|reversal|after all|slipped|delayed|rescheduled|retired|upgraded|downgraded|dropped|stopped|cleared|accepted|signed|declined|is over)\b|במקום|עכשיו|כבר לא|עברנו|עבר|החלפנו|שונה|עודכן|עדכון|נדחה|חדש|הועלה|ירד|חתמ|אישרו|סוכם|בוטל/i;
const contentTerms = (t: string) => new Set(terms(t).filter((w) => w.length >= 3));

/** Same subject: share >= 2 content terms covering a good part of the smaller note. */
export function sameSubject(a: string, b: string, min = 0.34): boolean {
  const A = subjectTerms(a), B = subjectTerms(b);
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n >= 2 && n / Math.min(A.size, B.size) >= min;
}
const subjectTerms = (t: string) => new Set([...contentTerms(t)].filter((w) => !/^\d+$/.test(w)));

/**
 * Read-time version chaining: if a shown entry has a NEWER entry in the same topic about the same subject
 * (and the newer one signals change, or the older is marked superseded), show the newer one first and tag the
 * older "(older)". This keeps "what's the current X" right even when agents never said `replaces`.
 */
function chainVersions(hits: Hit[], all: Hit[]): Hit[] {
  const entries = all.filter((c) => c.entry_date && c.kind !== "profile");
  const out: Hit[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    if (seen.has(h.id)) continue;
    const n = h.entry_date ? newerVersion(h, entries) : null;
    if (n) {
      if (!seen.has(n.id)) { out.push({ ...n, score: h.score, coverage: h.coverage }); seen.add(n.id); }
      out.push({ ...h, older: n.entry_date! }); seen.add(h.id);
      continue;
    }
    out.push(h); seen.add(h.id);
  }
  return out;
}

/** Does `e` (any topic, same day or later) explicitly update `h`? Used for profile lines vs. notes filed elsewhere. */
export function updates(e: Versioned, h: Versioned): boolean {
  return !!e.entry_date && !!h.entry_date && e.entry_date >= h.entry_date && e.id !== h.id && !e.superseded && CHANGE_WORDS.test(e.text) && sameSubject(subjectText(h), subjectText(e), 0.25);
}

type Versioned = { id: string; document_id?: string; ordinal?: number; topic_id: string | null; entry_date: string | null; superseded: boolean; text: string; keywords?: string | null };
/** Entry text plus the agent's keywords (translations, names): lets a Hebrew note and its English update share a subject. */
const subjectText = (h: Versioned) => (h.keywords ? `${h.text} ${h.keywords}` : h.text);
/** Is `e` saved after `h`? Later date, or same day further down the same document. */
const later = (e: Versioned, h: Versioned) => e.entry_date! > h.entry_date! ||
  (e.entry_date === h.entry_date && e.document_id !== undefined && e.document_id === h.document_id && (e.ordinal ?? 0) > (h.ordinal ?? 0));

/** The newest later entry (same topic) that updates `h`, if any. */
export function newerVersion<T extends Versioned>(h: T, entries: T[]): T | null {
  let best: T | null = null;
  for (const e of entries) {
    if (e.id === h.id || e.topic_id !== h.topic_id || !e.entry_date || e.superseded || !later(e, h)) continue;
    const ok = h.superseded ? sameSubject(subjectText(h), subjectText(e)) : CHANGE_WORDS.test(e.text) && sameSubject(subjectText(h), subjectText(e), 0.25);
    if (ok && (!best || later(e, best))) best = e;
  }
  return best;
}

// ---------- dedupe ----------

const distinguishing = (t: string) => new Set((t.match(/\b[A-Z][a-z]+\b|\b[\p{L}]*\d[\p{L}\d,.:/]*|[\u0590-\u05FF]{2,}/gu) ?? []).map((x) => x.toLowerCase().replace(/[,.:;/]+$/, "")));

/** Capitals that tell two things apart: "appendix B", "Room C", "LAX". Term matching drops short ones. "I" says nothing. */
const labels = (t: string) => new Set((t.replace(/(^|[.!?:;]\s+)A(?=\s)/g, "$1").match(/(?<![\p{L}\p{N}'’])[A-Z]{1,5}(?![\p{L}\p{N}'’])/gu) ?? []).filter((x) => x !== "I"));
/** Every label of `a` is somewhere in `b`, whatever its case. */
const hasLabels = (a: string, b: string) => { const B = new Set(b.toUpperCase().match(/[\p{L}\p{N}]+/gu) ?? []); return [...labels(a)].every((x) => B.has(x)); };

/** Is `note` a restatement of `old`? Near-identical terms, and no name/number present in one but not the other. */
export function isDuplicate(note: string, old: string): boolean {
  const A = contentTerms(note), B = contentTerms(old);
  if (!A.size || !B.size) return note.trim().toLowerCase() === old.trim().toLowerCase();
  let n = 0; for (const w of A) if (B.has(w)) n++;
  const jacc = n / (A.size + B.size - n);
  if (jacc < 0.6 && n / Math.min(A.size, B.size) < 0.85) return false;
  const dA = distinguishing(note), dB = distinguishing(old);
  const strip = (s: Set<string>) => new Set([...s].filter((x) => !STOP.has(x) && !/^(dr|the|a|an)$/.test(x)));
  const xa = strip(dA), xb = strip(dB);
  for (const x of xa) if (!xb.has(x) && !B.has(stem(x))) return false;
  for (const x of xb) if (!xa.has(x) && !A.has(stem(x))) return false;
  return hasLabels(note, old) && hasLabels(old, note);
}

/**
 * Does `big` already say everything `small` says? Nearly all of small's content terms appear in big, every number/date
 * of small is in big, and neither adds a negation or (for small) a change word the other lacks ("not", "moved to").
 * Used to skip a note that only restates an earlier one, and to merge a note that extends an earlier one.
 */
export function covers(big: string, small: string): boolean {
  const S = contentTerms(small), B = contentTerms(big);
  if (S.size < 3) return false;
  let n = 0; for (const w of S) if (B.has(w)) n++;
  if (n / S.size < 0.85) return false;
  const dS = distinguishing(small), dB = distinguishing(big);
  // Every number/date and name of small must be in big. The first word of a sentence may be a name too ("Tobias proofread
  // …" vs "Ingrid proofread …"), and a second copy costs less than a lost note, so only a generic subject is let through.
  for (const x of dS) if (!STOP.has(x) && !/^(users?|dr)$/.test(x) && !dB.has(x) && !B.has(stem(x))) return false;
  if (!hasLabels(small, big)) return false;
  // Negations must agree on what they negate: "Dana is vegetarian" is not covered by "Dana is no longer vegetarian".
  const nS = negated(small), nB = negated(big);
  for (const w of nB) if (S.has(w) && !nS.has(w)) return false;
  for (const w of nS) if (!nB.has(w)) return false;
  const ch = small.match(CHANGE_WORDS);
  if (ch && !big.toLowerCase().includes(ch[0].toLowerCase())) return false;
  return true;
}

/** Content terms within three words after a negation ("has not yet decided" → decid). */
function negated(t: string): Set<string> {
  const out = new Set<string>();
  const re = /(?:\b(?:not|no|never|without|nor)\b|n't\b|(?:^|\s)(?:לא|אין|בלי|טרם)(?=\s))((?:\s+[^\s]+){1,3})/gi;
  for (const m of t.matchAll(re)) for (const w of contentTerms(m[1])) out.add(w);
  return out;
}

// ---------- entry ids ----------

/** Stable short id of a dated entry (survives reindexing): what `remember` returns and accepts in `replaces`. */
export function entryId(e: { document_id: string; entry_date: string | null; text: string }): string {
  return "n_" + createHash("sha256").update(`${e.document_id}|${e.entry_date ?? ""}|${e.text}`).digest("hex").slice(0, 10);
}
export const ENTRY_ID_RE = /\bn_[0-9a-f]{10}\b/;


/** Use the same normalization as the retrieval index for UI links and revision history. */
export function entryWording(text: string): { text: string; superseded: boolean } {
  return { text: splitEntry(text.replace(SUPERSEDED, "").trim()).text, superseded: SUPERSEDED.test(text) };
}
