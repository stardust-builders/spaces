// Small line diff (LCS) for version history and proposed-document previews.
export type DiffLine = { t: "add" | "del" | "ctx" | "gap"; s: string };

export function lineDiff(a: string, b: string, context = 2): DiffLine[] {
  const A = (a ?? "").split("\n"), B = (b ?? "").split("\n");
  const n = A.length, m = B.length;
  if (n * m > 4_000_000) return [{ t: "gap", s: "Too large to compare." }];
  const L: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { out.push({ t: "ctx", s: A[i] }); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) out.push({ t: "add", s: B[j++] });
    else out.push({ t: "del", s: A[i++] });
  }
  // Collapse unchanged runs, keeping `context` lines around changes.
  const keep = out.map(() => false);
  out.forEach((d, k) => { if (d.t !== "ctx") for (let x = Math.max(0, k - context); x <= Math.min(out.length - 1, k + context); x++) keep[x] = true; });
  const res: DiffLine[] = [];
  let skipped = 0;
  out.forEach((d, k) => {
    if (keep[k]) { if (skipped) res.push({ t: "gap", s: `${skipped} unchanged line${skipped === 1 ? "" : "s"}` }); skipped = 0; res.push(d); }
    else skipped++;
  });
  if (skipped && res.length) res.push({ t: "gap", s: `${skipped} unchanged line${skipped === 1 ? "" : "s"}` });
  return res;
}

/** Lines present in b but not a (multiset), and vice versa. Cheap "what changed" for activity sentences. */
export function addedRemoved(a: string | null, b: string | null): { added: string[]; removed: string[] } {
  const count = new Map<string, number>();
  for (const l of (a ?? "").split("\n")) count.set(l, (count.get(l) ?? 0) + 1);
  const added: string[] = [];
  for (const l of (b ?? "").split("\n")) {
    const c = count.get(l) ?? 0;
    if (c > 0) count.set(l, c - 1); else added.push(l);
  }
  const removed: string[] = [];
  for (const [l, c] of count) for (let k = 0; k < c; k++) removed.push(l);
  return { added: added.filter((l) => l.trim()), removed: removed.filter((l) => l.trim()) };
}
