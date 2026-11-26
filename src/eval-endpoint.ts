/**
 * Runs an eval suite inside the deployed server (see /librarian/eval in handler.ts), so evals can use the production
 * AI Gateway key without anyone handling it. Synthetic fixture data, in-memory PGlite; returns tables, never note text
 * beyond the fixture's own.
 *   ?suite=librarian&model=zai/glm-5.3-flash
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
  return { error: "suite must be librarian or retrieval" };
}
