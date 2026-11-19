/**
 * Read-side replay of a past capture run: re-applies the exact `remember`/`write` calls the agents made (from
 * results/<run>/raw/capture/*.jsonl) to a fresh seeded space on the CURRENT server code, then runs each case's
 * conflict check. Measures whether today's ranking surfaces the user's latest decision, holding agent behavior fixed.
 * Usage: npx tsx scripts/evals/replay-capture.ts [results/<run>]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { freshDb, newSpace } from "./lib/server.js";
import { getContext, remember } from "../../src/context.js";
import { write } from "../../src/core.js";
import { has, pos } from "./lib/util.js";

const run = process.argv[2] ?? "scripts/evals/results/baseline-20261119-0910";
const cases = JSON.parse(readFileSync("scripts/evals/datasets/capture.json", "utf8")).cases;
const rows: string[] = [];
let ok = 0, n = 0;
for (const f of readdirSync(join(run, "raw/capture")).filter((f) => f.endsWith(".jsonl"))) {
  const c = cases.find((x: any) => f.startsWith(`${x.id}-`));
  if (!c?.conflict) continue;
  const db = await freshDb();
  const p = await newSpace(db, { seed: true, client: "replay" });
  for (const l of readFileSync(join(run, "raw/capture", f), "utf8").split("\n")) {
    if (!l.trim()) continue;
    const d = JSON.parse(l);
    for (const b of d.type === "assistant" ? d.message.content : []) {
      if (b.type !== "tool_use") continue;
      if (b.name === "mcp__spaces__remember") await db.transaction((tx) => remember(tx, p, b.input));
      if (b.name === "mcp__spaces__write") await db.transaction((tx) => write(tx, p, b.input)).catch(() => {});
    }
  }
  const md = await getContext(db, p, c.conflict.task);
  const good = has(md, c.conflict.current) && (!has(md, c.conflict.old) || pos(md, c.conflict.current) < pos(md, c.conflict.old));
  rows.push(`| ${f.replace(".jsonl", "")} | ${good} |`); n++; if (good) ok++;
  await db.close();
}
console.log(`| case | conflict ok |\n|---|---|\n${rows.join("\n")}\n\nconflict ok: ${ok}/${n} = ${(ok / n).toFixed(2)}`);
