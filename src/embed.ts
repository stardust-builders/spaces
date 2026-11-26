/**
 * Optional embeddings. EMBEDDINGS=none (default) | local | gateway.
 *  - local: @huggingface/transformers + Xenova/multilingual-e5-small (free, in-process; heavy, used for evals).
 *  - gateway: Vercel AI Gateway (AI_GATEWAY_API_KEY; default openai/text-embedding-3-small, ~$0.02 per million tokens), or
 *    another OpenAI-compatible endpoint via EMBEDDINGS_URL + EMBEDDINGS_API_KEY. Set it on BOTH Vercel projects: the web
 *    app's search uses the same index.
 *  Tune EMBEDDINGS_FLOOR per model with the retrieval eval (local e5-small: 0.84 adds recall without extra noise).
 * Failures never break a tool call: callers fall back to lexical ranking.
 */
export interface Embedder { name: string; embed(texts: string[], role: "query" | "passage"): Promise<number[][]> }

let cached: Promise<Embedder | null> | undefined;
export function embedder(): Promise<Embedder | null> {
  return (cached ??= make().catch((error) => {
    cached = undefined;
    throw error;
  }));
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
  if (mode === "gateway") {
    // Vercel AI Gateway by default (AI_GATEWAY_API_KEY, the same key the librarian uses), or any OpenAI-compatible
    // endpoint via EMBEDDINGS_URL + EMBEDDINGS_API_KEY. Zero-data-retention providers only: if the gateway can't honour
    // that, the call fails and search quietly falls back to words (fail closed, never to a provider that keeps data).
    const url = process.env.EMBEDDINGS_URL ?? "https://ai-gateway.vercel.sh/v1/embeddings";
    const key = process.env.EMBEDDINGS_API_KEY ?? process.env.AI_GATEWAY_API_KEY ?? process.env.VERCEL_OIDC_TOKEN;
    if (!key) return null;
    const model = process.env.EMBEDDINGS_MODEL ?? "openai/text-embedding-3-small";
    const gateway = url.startsWith("https://ai-gateway.vercel.sh/");
    return {
      name: `gateway:${model}`,
      embed: async (texts) => {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, input: texts, dimensions: 384, ...(gateway ? { providerOptions: { gateway: { zeroDataRetention: true } } } : {}) }),
          signal: AbortSignal.timeout(4000) });
        if (!r.ok) throw new Error(`embeddings ${r.status}`);
        return ((await r.json()).data as { embedding: number[] }[]).map((d) => d.embedding);
      },
    };
  }
  return null;
}
