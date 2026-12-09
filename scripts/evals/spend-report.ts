/**
 * Cost per answer by arm for a past lift run, rebuilt from its raw transcripts (same numbers the lift report now
 * prints), so runs from before the spend table existed can be compared.
 *   npx tsx scripts/evals/spend-report.ts scripts/evals/results/<run> [more runs…]
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseStream } from "./lib/claude.js";
import { spend, spendRows, type Spend } from "./suites/lift.js";

for (const run of process.argv.slice(2)) {
  const dir = join(run, "raw", "lift");
  if (!existsSync(dir)) { console.log(`${run}: no raw/lift transcripts`); continue; }
  const ids = [...new Set(readdirSync(dir).map((f) => f.match(/^(.*)-[ABC]\.jsonl$/)?.[1]).filter(Boolean) as string[])];
  const rows = ids.map((id) => {
    const t = Object.fromEntries((["A", "B", "C"] as const).map((a) => {
      const f = join(dir, `${id}-${a}.jsonl`);
      return [a, existsSync(f) ? parseStream(readFileSync(f, "utf8")) : null];
    })) as Record<"A" | "B" | "C", ReturnType<typeof parseStream> | null>;
    const ok = !!(t.A?.ok && t.B?.ok && t.C?.ok);
    const model = id.split("-")[1];
    return { model, ok, spend: (ok ? { A: spend(t.A!), B: spend(t.B!), C: spend(t.C!) } : {}) as Record<"A" | "B" | "C", Spend> };
  });
  const models = [...new Set(rows.map((r) => r.model))];
  console.log(`\n${run} (${rows.filter((r) => r.ok).length} of ${rows.length} cases with all arms ok)`);
  console.table(spendRows(rows, models));
}
