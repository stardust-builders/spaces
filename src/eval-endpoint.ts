/**
 * Runs an eval suite inside the deployed server (see /librarian/eval in handler.ts), so evals can use the production
 * AI Gateway key without anyone handling it. Synthetic fixture data, in-memory PGlite; returns tables, never note text
 * beyond the fixture's own.
 *   ?suite=librarian&model=zai/glm-5.3-flash
 *   ?suite=refile&models=zai/glm-5.3-flash,typesafe-ai/jev-1.14.0[&all=1]   (all=1: every fixture note, not 6 per topic)
 *   ?suite=retrieval&embeddings=openai/text-embedding-3-small&floor=0.84   (embeddings=none for the baseline)
 */
import { resetEmbedder } from "./embed.js";

const MODEL_RE = /^([a-z0-9][a-z0-9-]*\/[a-zA-Z0-9][a-zA-Z0-9._:-]*|claude-[a-z0-9-]+)$/;

export async function runEval(params: URLSearchParams): Promise<unknown> {
  const suite = params.get("suite");
  const o = { models: [], concurrency: 1, outDir: "/tmp", log: () => {}, limit: params.get("limit") ? Number(params.get("limit")) : undefined };
  const t0 = Date.now();
  if (suite === "librarian") {
    const model = params.get("model") ?? undefined;
    if (model && !MODEL_RE.test(model)) return { error: "bad model" };
    const { librarian } = await import("../scripts/evals/suites/librarian.js");
    const r = await librarian(o, { model });
    return { suite, model: r.metrics.model, seconds: Math.round((Date.now() - t0) / 1000), tables: r.tables, failures: r.failures.items.slice(0, 20) };
  }
  if (suite === "retrieval") {
    const emb = params.get("embeddings") ?? "none";
    if (emb !== "none" && !MODEL_RE.test(emb)) return { error: "bad embeddings model" };
    const keys = ["EMBEDDINGS", "EMBEDDINGS_MODEL", "EMBEDDINGS_FLOOR", "EMBEDDINGS_BAND"];
    const saved = keys.map((k) => process.env[k]);
    try {
      if (emb === "none") process.env.EMBEDDINGS = "none";
      else Object.assign(process.env, { EMBEDDINGS: "gateway", EMBEDDINGS_MODEL: emb });
      for (const k of ["floor", "band"] as const) { const v = params.get(k); if (v && Number.isFinite(Number(v))) process.env[`EMBEDDINGS_${k.toUpperCase()}`] = v; }
      resetEmbedder();
      const { retrieval } = await import("../scripts/evals/suites/offline.js");
      const r = await retrieval(o);
      return { suite, embeddings: emb, floor: process.env.EMBEDDINGS_FLOOR ?? "default", seconds: Math.round((Date.now() - t0) / 1000), tables: r.tables.slice(0, 2) };
    } finally {
      keys.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; });
      resetEmbedder();
    }
  }
  if (suite === "refile") {
    // ?suite=refile&models=zai/glm-5.3-flash,typesafe-ai/jev-1.14.0 — filing decisions only, head to head.
    const models = (params.get("models") ?? "").split(",").map((m) => m.trim()).filter(Boolean).slice(0, 4);
    if (!models.length || models.some((m) => !MODEL_RE.test(m))) return { error: "bad models" };
    const { refileSuite } = await import("../scripts/evals/suites/refile.js");
    const r = await refileSuite({ models, limit: o.limit, all: params.get("all") === "1" });
    return { suite, seconds: Math.round((Date.now() - t0) / 1000), ...r };
  }
  return { error: "suite must be librarian, retrieval or refile" };
}
