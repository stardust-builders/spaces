/**
 * Optional embeddings. EMBEDDINGS=none (default) | local | gateway.
 *  - local: @huggingface/transformers + Xenova/multilingual-e5-small (free, in-process; heavy, used for evals).
 *  - gateway: OpenAI-compatible /embeddings endpoint (e.g. Vercel AI Gateway) via EMBEDDINGS_URL + EMBEDDINGS_API_KEY.
 * Failures never break a tool call: callers fall back to lexical ranking.
 */
export interface Embedder { name: string; embed(texts: string[], role: "query" | "passage"): Promise<number[][]> }

let cached: Promise<Embedder | null> | undefined;
export function embedder(): Promise<Embedder | null> {
  return (cached ??= make());
}
export function resetEmbedder() { cached = undefined; }

async function make(): Promise<Embedder | null> {
  const mode = process.env.EMBEDDINGS ?? "none";
  if (mode === "local") {
    // Indirect import so no bundler (esbuild, Next) ever tries to resolve or include it.
    const load = new Function("m", "return import(m)") as (m: string) => Promise<any>;
    const { pipeline } = await load("@huggingface/transformers");
    const ext = await pipeline("feature-extraction", process.env.EMBEDDINGS_MODEL ?? "Xenova/multilingual-e5-small", { dtype: "q8" });
    return { name: "local", embed: async (texts, role) => (await ext(texts.map((t) => `${role}: ${t}`), { pooling: "mean", normalize: true })).tolist() };
  }
  if (mode === "gateway" && process.env.EMBEDDINGS_URL && process.env.EMBEDDINGS_API_KEY) {
    const model = process.env.EMBEDDINGS_MODEL ?? "openai/text-embedding-3-small";
    return {
      name: "gateway",
      embed: async (texts) => {
        const r = await fetch(process.env.EMBEDDINGS_URL!, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.EMBEDDINGS_API_KEY}` },
          body: JSON.stringify({ model, input: texts, dimensions: 384 }), signal: AbortSignal.timeout(4000) });
        if (!r.ok) throw new Error(`embeddings ${r.status}`);
        return ((await r.json()).data as { embedding: number[] }[]).map((d) => d.embedding);
      },
    };
  }
  return null;
}
