/**
 * Refile suite: the librarian's filing decision only, head to head across models, on the exact input production sees.
 *
 * Setup is the librarian suite's refile space (10 fixture topics, 60 labeled notes saved with `remember` and no slug).
 * Server rules file some; the rest wait in Unsorted. Each model then decides, for those Unsorted notes only:
 *  - LLMs (e.g. zai/glm-5.3-flash): one structured call with the production refile prompt (REFILE_SYSTEM + refilePrompt).
 *  - Jev (typesafe-ai/…): AI Gateway's native Decisions API, one request per note with one `choice` question whose
 *    choices are the space's topics plus "none". A pick below a confidence floor stays Unsorted; floors are applied
 *    afterwards to the same answers, so they cost nothing extra.
 * Nothing is written back: this measures decisions, cost and time, not the move itself.
 * Spends real money (cents): needs AI Gateway credentials, so it normally runs through the server's /librarian/eval.
 */
import { write } from "../../../src/core.js";
import { remember } from "../../../src/context.js";
import { costUsd, GATEWAY, gatewayKey, modelFor, refileContext, refilePrompt, REFILE_SCHEMA, REFILE_SYSTEM, type RefileContext } from "../../../src/librarian.js";
import { NOTES, TOPICS } from "../fixtures/space.js";
import { freshDb, newSpace } from "../lib/server.js";
import { clip } from "../lib/util.js";
import { readFileSync } from "node:fs";

const NONE = "none";
const FLOORS = [0, 0.5, 0.7, 0.9];
export const isJev = (model: string) => model.startsWith("typesafe-ai/");

/** One model's decision for one Unsorted note: a topic slug, or null to leave it Unsorted. */
type Pick = { id: string; slug: string | null; confidence?: number };
type Decided = { model: string; picks: Pick[]; usd: number; ms: number; calls: number; errors: string[]; sample?: unknown };

/** The decision setup: the refile context and the label of every Unsorted note. Exported for tests. */
export async function setup(limit?: number, all = false): Promise<{ ctx: RefileContext; label: Map<string, string> } | null> {
  const cfg = JSON.parse(readFileSync(new URL("../datasets/organization.json", import.meta.url), "utf8"));
  const labeled = Object.keys(TOPICS).flatMap((t) => NOTES.filter((n) => n.topic === t).slice(0, all ? undefined : cfg.perTopic)).slice(0, limit ? limit * 10 : undefined);
  const db = await freshDb();
  try {
    const p = await newSpace(db);
    for (const [slug, t] of Object.entries(TOPICS))
      await write(db, p, { stance: "confirmed", shape: "overview", confirm_create: true, create_topic: { title: t.title, slug, summary: t.summary, confirm: true }, fields: { title: t.title, summary: t.summary, body: `# ${t.title}\n\n${t.summary}.\n` } });
    for (const n of labeled) await db.transaction((tx) => remember(tx, p, { note: n.text, kind: n.kind, at: n.at }));
    const ctx = await refileContext(db, p);
    if (!ctx) return null;
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    const label = new Map<string, string>();
    for (const n of ctx.notes) {
      const src = labeled.find((l) => norm(l.text).startsWith(norm(n.text).slice(0, 80)) || norm(n.text).startsWith(norm(l.text).slice(0, 80)));
      if (src?.topic) label.set(n.id, src.topic);
    }
    return { ctx, label };
  } finally { await db.close(); }
}

async function decideLlm(model: string, ctx: RefileContext): Promise<Decided> {
  const t0 = Date.now();
  const m = modelFor(model);
  try {
    const { data, usage } = await m.json(REFILE_SYSTEM, refilePrompt(ctx), REFILE_SCHEMA);
    const moves = new Map<string, string>((Array.isArray(data?.moves) ? data.moves : []).map((mv: any) => [String(mv?.id ?? ""), String(mv?.topic ?? "").trim().toLowerCase()]));
    const picks = ctx.notes.map((n) => ({ id: n.id, slug: moves.get(n.id) || null }));
    return { model, picks, usd: costUsd(model, usage), ms: Date.now() - t0, calls: 1, errors: [] };
  } catch (e: any) {
    return { model, picks: ctx.notes.map((n) => ({ id: n.id, slug: null })), usd: e?.usage ? costUsd(model, e.usage) : 0, ms: Date.now() - t0, calls: 1, errors: [String(e?.message ?? e)] };
  }
}

/** The Jev question for one note: which existing topic (or none). */
export function jevRequest(model: string, ctx: RefileContext, note: RefileContext["notes"][number]) {
  return {
    model,
    input: note.text.slice(0, 2000),
    questions: [{
      type: "choice",
      name: "topic",
      instructions: "This is a note saved in a personal memory app. Which of the user's topics is it about? Pick \"none\" when no topic clearly fits: leaving a note unsorted is better than filing it in the wrong topic.",
      choices: [
        ...ctx.topics.map((t) => ({ value: t.slug, description: clip(`${t.title}${t.summary ? ` — ${t.summary}` : ""}${t.recent.length ? `. Recent notes: ${t.recent.join(" | ")}` : ""}`, 400) })),
        { value: NONE, description: "None of these topics clearly fits" },
      ],
    }],
    providerOptions: { gateway: { zeroDataRetention: true, disallowPromptTraining: true } },
  };
}

/** Reads the chosen value and its confidence from a Decisions answer, tolerating the field-name variants in the docs. */
export function readChoice(out: any): { value: string | null; confidence?: number } {
  const answers = Array.isArray(out?.answers) ? out.answers : out?.answers ? Object.entries(out.answers).map(([name, a]: any) => ({ name, ...a })) : [];
  const a = answers.find((x: any) => x?.name === "topic") ?? answers[0];
  if (!a) return { value: null };
  const value = a.choice ?? a.value ?? a.answer ?? null;
  // Confidence here = the chosen option's probability (Vercel's `confidence` is a spread measure, so it isn't used).
  // `probabilities` comes as a map in the docs and as [{ value, probability }] from the live API.
  const probs = a.probabilities;
  const p = Array.isArray(probs) ? probs.find((x: any) => x?.value === value)?.probability : probs?.[value] ?? a.probability;
  return { value: value === null ? null : String(value), confidence: typeof p === "number" ? p : undefined };
}

async function decideJev(model: string, ctx: RefileContext, fetcher: typeof fetch = fetch): Promise<Decided> {
  const t0 = Date.now();
  const key = await gatewayKey();
  const errors: string[] = [];
  let usd = 0, sample: unknown;
  const picks: Pick[] = new Array(ctx.notes.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < ctx.notes.length; i = next++) {
      const n = ctx.notes[i];
      try {
        const res = await fetcher(`${GATEWAY}/decisions`, {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: JSON.stringify(jevRequest(model, ctx, n)),
        });
        // Synthetic fixture notes only, so the error body is safe to show (it helps pin down the request shape).
        if (!res.ok) { errors.push(`http_${res.status}: ${clip(await res.text(), 300)}`); picks[i] = { id: n.id, slug: null }; continue; }
        const out: any = await res.json();
        sample ??= { answers: out?.answers, usage: out?.usage, cost: out?.provider_metadata?.gateway?.cost };
        const c = Number(out?.provider_metadata?.gateway?.cost);
        usd += Number.isFinite(c) ? c : Number(out?.usage?.input_tokens ?? 0) * 0.042 / 1e6;
        const { value, confidence } = readChoice(out);
        picks[i] = { id: n.id, slug: value && value !== NONE ? value : null, confidence };
      } catch (e: any) {
        errors.push(String(e?.name ?? e)); picks[i] = { id: n.id, slug: null };
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { model, picks, usd, ms: Date.now() - t0, calls: ctx.notes.length, errors: [...new Set(errors)].slice(0, 5), sample };
}

function score(picks: Pick[], label: Map<string, string>, floor = 0) {
  const scored = picks.filter((p) => label.has(p.id));
  const filed = scored.map((p) => (p.slug && (p.confidence === undefined || p.confidence >= floor) ? p.slug : null));
  const n = scored.length || 1;
  const right = filed.filter((s, i) => s === label.get(scored[i].id)).length;
  const wrong = filed.filter((s, i) => s && s !== label.get(scored[i].id)).length;
  return { notes: scored.length, "filed right": +(right / n).toFixed(2), "left unsorted": +((n - right - wrong) / n).toFixed(2), misfiled: +(wrong / n).toFixed(2) };
}

const MODEL_RE = /^([a-z0-9][a-z0-9-]*\/[a-zA-Z0-9][a-zA-Z0-9._:-]*|claude-[a-z0-9-]+)$/;

export async function refileSuite(opts: { models: string[]; limit?: number; all?: boolean; fetcher?: typeof fetch }) {
  const models = opts.models.filter((m) => MODEL_RE.test(m));
  const s = await setup(opts.limit, opts.all);
  if (!s) return { error: "no unsorted notes" };
  const runs = await Promise.all(models.map((m) => (isJev(m) ? decideJev(m, s.ctx, opts.fetcher) : decideLlm(m, s.ctx))));
  const rows = runs.flatMap((r) => (isJev(r.model) ? FLOORS : [0]).map((floor) => ({
    model: r.model, ...(isJev(r.model) ? { "confidence floor": floor } : {}), ...score(r.picks, s.label, floor),
    "cost $": +r.usd.toFixed(6), seconds: +(r.ms / 1000).toFixed(1), calls: r.calls,
  })));
  const failures = runs.flatMap((r) => r.picks.filter((p) => p.slug && s.label.has(p.id) && p.slug !== s.label.get(p.id))
    .map((p) => `${r.model}: \`${p.slug}\`${p.confidence !== undefined ? ` (${p.confidence.toFixed(2)})` : ""} instead of \`${s.label.get(p.id)}\`: "${clip(s.ctx.notes.find((x) => x.id === p.id)!.text, 80)}"`));
  return {
    unsorted: s.ctx.notes.length, labeled: s.label.size, topics: s.ctx.topics.length,
    tables: [{ title: "Filing the notes server rules left in Unsorted", rows }],
    errors: Object.fromEntries(runs.filter((r) => r.errors.length).map((r) => [r.model, r.errors])),
    jevSample: runs.find((r) => r.sample)?.sample,
    failures: failures.slice(0, 30),
  };
}
