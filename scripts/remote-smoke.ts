/** Remote E2E smoke test. Set SPACES_TOKEN_CLAUDE_CODE and SPACES_TOKEN_CHATGPT.
 *  Write checks run when the server lists write. It is listed by default and can be disabled with SPACES_WRITE_TOOL=off.
 *  SPACES_URL must point to the MCP endpoint of the disposable instance under test.
 *  Optional: VERCEL_BYPASS (protection-bypass secret, to test a protected preview deployment). */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const { SPACES_URL, SPACES_TOKEN_CLAUDE_CODE, SPACES_TOKEN_CHATGPT } = process.env;
if (!SPACES_URL || !SPACES_TOKEN_CLAUDE_CODE || !SPACES_TOKEN_CHATGPT) {
  throw new Error("Set SPACES_URL and two test tokens for the same disposable space.");
}
const url = new URL(SPACES_URL);
const bypass: Record<string, string> = process.env.VERCEL_BYPASS ? { "x-vercel-protection-bypass": process.env.VERCEL_BYPASS } : {};
const results: [string, boolean, string?][] = [];
const check = (name: string, ok: boolean, info?: string) => results.push([name, ok, info]);
const parse = (r: any) => JSON.parse(r.content[0].text);
async function connect(token: string) {
  const c = new Client({ name: "remote-smoke", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${token}`, ...bypass } } }));
  return c;
}
const run = Date.now().toString(36);

const health = await (await fetch(new URL("/health", url), { headers: bypass })).json().catch(() => ({}));
check("health: db up", health.ok === true && health.db === "up", JSON.stringify(health));
const r401 = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...bypass }, body: "{}" });
const wa = r401.headers.get("www-authenticate") ?? "";
check("401 without token", r401.status === 401 && /^Bearer/.test(wa), String(r401.status));
const prm = wa.match(/resource_metadata="([^"]+)"/)?.[1];
if (prm) {
  const meta = await (await fetch(prm, { headers: bypass })).json();
  const as = meta.authorization_servers?.[0];
  const asMeta = as ? await (await fetch(`${as}/.well-known/oauth-authorization-server`)).json() : {};
  check("OAuth discovery (401 hint -> resource metadata -> AuthKit)", (meta.resource === url.href || !!bypass["x-vercel-protection-bypass"]) && !!asMeta.registration_endpoint && asMeta.issuer === as,
    `resource=${meta.resource} as=${as} dcr=${!!asMeta.registration_endpoint}`);
}

const big = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${SPACES_TOKEN_CLAUDE_CODE}`, ...bypass }, body: "x".repeat(600_000) });
check("oversized request -> 413", big.status === 413, String(big.status));
const a = await connect(SPACES_TOKEN_CLAUDE_CODE!);
const tools = (await a.listTools()).tools.map((t) => t.name).sort();
const hasWrite = tools.includes("write");
check("listed tools (get_context, remember, search; write unless disabled)", JSON.stringify(tools.filter((t) => t !== "write")) === '["get_context","remember","search"]', tools.join(","));
check("initialize instructions are generic", (a.getInstructions() ?? "").includes("ask before every save") && !/## (This user|Profile|Topics)/.test(a.getInstructions() ?? ""));
const gc: any = await a.callTool({ name: "get_context", arguments: {} });
check("get_context returns profile + topic map", /## Profile[\s\S]*## Topics/.test(gc.content[0].text), `${gc.content[0].text.length} chars`);
check("get_context has one result without a footer", gc.content.length === 1 && !gc.content[0].text.includes("— Spaces: learned something durable"));

const byId = async (c: Client, id: string) => parse(await c.callTool({ name: "search", arguments: { ids: [id] } })).results[0];
const created = !hasWrite ? null : parse(await a.callTool({ name: "write", arguments: {
  stance: "confirmed", shape: "log", create_topic: { title: `Smoke ${run}`, slug: `smoke-${run}`, confirm: true },
  append: { body: `Decided ${run}: oak countertops.` } } }));
const heb = !created ? null : parse(await a.callTool({ name: "write", arguments: {
  stance: "confirmed", shape: "artifact", slug: "hebrew-notes", topic_id: created.topic_id,
  fields: { title: `סיכום פגישה ${run}`, body: "החלטנו להשתמש ב-Postgres לחיפוש בעברית ובאנגלית." }, confirm_create: true } }));
if (heb && !heb.created) throw new Error(`Hebrew fixture not created: ${JSON.stringify(heb)}`);

const rem1 = parse(await a.callTool({ name: "remember", arguments: { note: `Smoke ${run}: chose quartz countertops.`, topic: `smoke-${run}`, kind: "decision" } }));
const rem2 = parse(await a.callTool({ name: "remember", arguments: { note: `Smoke ${run}: chose quartz countertops`, topic: `smoke-${run}` } }));
const logDoc = await byId(a, rem1.id);
check("remember appends (proposed, dated) and dedupes", rem1.status === "saved" && rem1.where === `/topics/smoke-${run}/log` && rem2.status === "duplicate"
  && new RegExp(`^- \\d{4}-\\d{2}-\\d{2} · proposed · decision — Smoke ${run}`, "m").test(logDoc.body), `${rem1.status}/${rem2.status} -> ${rem1.where}`);
const newSlug = `newtopic-${Date.now() % 100000}`;
const rem3 = parse(await a.callTool({ name: "remember", arguments: { note: `Smoke ${newSlug}: remember with a new slug creates the topic.`, topic: newSlug, kind: "fact" } }));
const remC = parse(await a.callTool({ name: "remember", arguments: { note: `Smoke ${run}: user confirmed oak.`, topic: `smoke-${run}`, stance: "confirmed" } }));
check("remember accepts stance=confirmed", remC.status === "saved" && remC.stance === "confirmed", remC.stance);
const toolsFull = (await a.listTools()).tools;
for (const name of hasWrite ? ["remember", "write"] : ["remember"]) {
  const annotations = toolsFull.find((tool) => tool.name === name)?.annotations;
  check(`${name} is annotated as destructive`, annotations?.destructiveHint === true && annotations.readOnlyHint === false && annotations.openWorldHint === false);
}
check("every tool has title + annotations", toolsFull.every((t: any) => t.title && t.annotations && (t.annotations.readOnlyHint !== undefined || t.annotations.destructiveHint !== undefined)));
check("remember with new topic slug creates it", rem3.created_topic === true && rem3.where === `/topics/${newSlug}/log`, rem3.where);
const newOv = parse(await a.callTool({ name: "search", arguments: { shape: "overview", query: "" , limit: 50 } })).results.find((r: any) => r.path === `/topics/${newSlug}/overview`);
if (newOv && hasWrite) await a.callTool({ name: "write", arguments: { id: newOv.id, expected_revision: newOv.revision, stance: "confirmed", fields: { status: "archived" }, topic_update: { status: "archived" } } });
await a.close();
const b = await connect(SPACES_TOKEN_CHATGPT!);
check("initialize instructions match across connections", b.getInstructions() === a.getInstructions());
const found = parse(await b.callTool({ name: "search", arguments: { query: created ? `Decided ${run}` : `Smoke ${run} quartz countertops`, ...(created ? { topic_id: created.topic_id } : {}) } }));
const doc = found.results[0] && await byId(b, found.results[0].id);
check("cross-token write/read with provenance", doc?.body?.includes(created ? `Decided ${run}` : `Smoke ${run}`) && doc.provenance?.agent_client_id === "claude-code" && ["confirmed", "proposed"].includes(doc.provenance?.stance),
  `read via chatgpt token, provenance=${doc?.provenance?.agent_client_id}/${doc?.provenance?.stance}`);

if (created && heb) {
const titles = async (q: string) => parse(await b.callTool({ name: "search", arguments: { query: q, topic_id: created.topic_id } })).results.map((r: any) => r.id);
check("Hebrew exact word (להשתמש)", (await titles("להשתמש"))[0] === heb.id);
check("Hebrew prefixed form (חיפוש → לחיפוש)", (await titles("חיפוש")).includes(heb.id));
check("Hebrew title (פגישה)", (await titles("פגישה"))[0] === heb.id);

const stale = await b.callTool({ name: "write", arguments: { id: doc.id, expected_revision: doc.revision - 1, stance: "confirmed", append: { body: "stale" } } });
const sp = parse(stale);
const ok = await b.callTool({ name: "write", arguments: { id: doc.id, expected_revision: doc.revision, stance: "proposed", append: { body: "fresh" } } });
check("stale revision -> conflict, then fresh write ok", stale.isError === true && sp.error === "conflict" && sp.current_revision === doc.revision && !ok.isError, `conflict current_revision=${sp.current_revision}`);

// cleanup: archive the smoke topic so it doesn't clutter bootstrap
const ov = parse(await b.callTool({ name: "search", arguments: { shape: "overview", topic_id: created.topic_id } })).results[0];
await b.callTool({ name: "write", arguments: { id: ov.id, expected_revision: ov.revision, stance: "confirmed", fields: { status: "archived" }, topic_update: { status: "archived" } } });
} else console.log("SKIP  write checks (write tool not offered)");
await b.close();

for (const [n, p, i] of results) console.log(`${p ? "PASS" : "FAIL"}  ${n}${i ? `  (${i})` : ""}`);
process.exit(results.every((r) => r[1]) ? 0 : 1);
