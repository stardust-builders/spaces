import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30000,
    hookTimeout: 60000,
    fileParallelism: false,
    // Nested checkouts contain their own copies of the suite, often on older revisions.
    exclude: [...configDefaults.exclude, "**/.claude/worktrees/**"],
  },
});
