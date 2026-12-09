import { describe, expect, it } from "vitest";
import { embedder, embeddingSetting, withEmbeddingSettings } from "../src/embed.js";

describe("embedding settings", () => {
  it("keeps eval overrides inside their own call tree", async () => {
    const before = process.env.EMBEDDINGS;
    delete process.env.EMBEDDINGS;
    try {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const evalRun = withEmbeddingSettings({ EMBEDDINGS: "gateway", EMBEDDINGS_MODEL: "openai/x" }, async () => {
        await gate; // a live request runs while the eval is in flight
        return [embeddingSetting("EMBEDDINGS"), embeddingSetting("EMBEDDINGS_MODEL")];
      });
      // Live traffic on the same instance still sees the environment, and gets no embedder.
      expect(embeddingSetting("EMBEDDINGS")).toBeUndefined();
      expect(await embedder()).toBeNull();
      release();
      expect(await evalRun).toEqual(["gateway", "openai/x"]);
      expect(process.env.EMBEDDINGS).toBeUndefined();
      expect(embeddingSetting("EMBEDDINGS")).toBeUndefined();
    } finally {
      if (before === undefined) delete process.env.EMBEDDINGS; else process.env.EMBEDDINGS = before;
    }
  });
});
