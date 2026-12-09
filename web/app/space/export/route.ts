import { zipSync, strToU8 } from "fflate";
import { exportSpace } from "../../../../src/core";
import { requireCtx, inSpace } from "@/lib/space";

export const dynamic = "force-dynamic";

export async function GET() {
  const c = await requireCtx("/space/settings");
  const files = await inSpace(c, (tx) => exportSpace(tx, c.p));
  const tree: Record<string, Uint8Array> = {};
  for (const [path, body] of Object.entries(files)) tree[`spaces-export${path}`] = strToU8(body);
  tree["spaces-export/README.md"] = strToU8(`# ${c.spaceName}\n\nExported ${new Date().toISOString()} from Spaces. Plain Markdown; frontmatter carries id, revision and stance.\n`);
  const zip = zipSync(tree, { level: 6 });
  const name = `spaces-${c.spaceName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export"}-${new Date().toISOString().slice(0, 10)}.zip`;
  return new Response(zip as unknown as BodyInit, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
}
