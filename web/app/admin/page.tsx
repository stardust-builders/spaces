import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { agentLabel } from "../../../src/agents";
import { librarianConfig } from "../../../src/librarian-config";

const n = (x: any) => Number(x ?? 0).toLocaleString("en-US");
const mb = (b: any) => { const x = Number(b ?? 0); return x < 1048576 ? `${(x / 1024).toFixed(0)} KB` : `${(x / 1048576).toFixed(1)} MB`; };
const t = (d: any) => new Date(d).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" });

/** Operator health view. Owner connection (not tenant-scoped); only for ADMIN_EMAILS. Shows metadata, never document bodies. */
/** Deploy bridge for migration 010's admin functions: fall back only when the function doesn't exist yet. */
const before010 = <T,>(fallback: () => Promise<T>) => (e: unknown): Promise<T> => {
  if ((e as { code?: string })?.code === "42883") return fallback();
  throw e;
};

export default async function Admin() {
  await requireAdmin();
  const d = db();
  const started = Date.now();
  const [[tot], [h24], byTool, byClient, errors, signups, big, [dbsize], tokens] = await Promise.all([
    // Note-table counts come from owner-run functions (migration 010): the runtime role can't read them across tenants.
    // Before 010 is applied (42883) the app still runs as the owner, so the inline counts work.
    d.query(`select (select count(*) from accounts) accounts, (select count(*) from spaces) spaces,
              c.docs, c.topics, (select count(*) from agents) agents, c.revisions from admin_content_counts() c`).catch(before010(() => d.query(
      `select (select count(*) from accounts) accounts, (select count(*) from spaces) spaces,
              (select count(*) from documents where status<>'deleted') docs, (select count(*) from topics) topics,
              (select count(*) from agents) agents, (select count(*) from revisions) revisions`))),
    d.query(`select count(*) calls, count(*) filter (where not ok) errs, count(distinct account_id) active,
              percentile_disc(0.5) within group (order by latency_ms) p50, percentile_disc(0.95) within group (order by latency_ms) p95
              from calls where ts > now() - interval '24 hours'`),
    d.query(`select tool, count(*) n, count(*) filter (where not ok) errs, percentile_disc(0.95) within group (order by latency_ms) p95
              from calls where ts > now() - interval '24 hours' group by tool order by n desc limit 20`),
    d.query(`select agent_id, max(client_name) client_name, count(*) n, count(distinct account_id) accounts
              from calls where ts > now() - interval '24 hours' group by agent_id order by n desc limit 15`),
    d.query(`select ts, tool, error_code, agent_id, left(coalesce(detail,''), 300) detail from calls where not ok order by ts desc limit 25`),
    d.query(`select to_char(date_trunc('day', created_at at time zone 'UTC'), 'YYYY-MM-DD') as day, count(*) n
              from accounts where created_at > now() - interval '14 days' group by 1 order by 1 desc`),
    d.query(`select email, bytes_used, docs from admin_largest_spaces(10)`).catch(before010(() => d.query(
      `select a.email, s.bytes_used, (select count(*) from documents x where x.space_id=s.id) docs
         from spaces s join accounts a on a.id=s.account_id order by s.bytes_used desc nulls last limit 10`))),
    d.query(`select pg_database_size(current_database()) bytes`),
    d.query(`select count(*) filter (where revoked_at is null and (expires_at is null or expires_at > now())) active,
              count(*) filter (where expires_at < now() + interval '14 days' and expires_at > now() and revoked_at is null) expiring from api_tokens`),
  ]);
  const errRate = Number(h24.calls) ? ((100 * Number(h24.errs)) / Number(h24.calls)).toFixed(1) : "0.0";
  // Librarian spend this month (the table exists once migration 008 is applied).
  const [lib] = await d.query("select coalesce(sum(cost_usd),0)::float usd from librarian_runs where started_at >= date_trunc('month', now())").catch(() => [null]);
  const libCap = lib ? (await librarianConfig(d)).monthlyUsd : 0;
  return (
      <main id="main">
        <div className="admin-h"><div><h1>Health</h1><p className="mut sm">Operator view · times UTC · query {Date.now() - started} ms · no document contents shown</p></div></div>
        <div className="kpis">
          {[["Accounts", n(tot.accounts)], ["Active 24h", n(h24.active)], ["Calls 24h", n(h24.calls)], ["Error rate", `${errRate}%`],
            ["p50 / p95", `${h24.p50 ?? "–"} / ${h24.p95 ?? "–"} ms`], ["DB size", `${mb(dbsize.bytes)} / 512 MB`],
            ["Documents", n(tot.docs)], ["Revisions", n(tot.revisions)], ["Agents", n(tot.agents)], ["Active keys", `${n(tokens[0]?.active)} (${n(tokens[0]?.expiring)} expiring)`],
            ["Librarian (month)", lib ? `$${Number(lib.usd).toFixed(2)} / $${libCap.toFixed(2)}` : "not set up"]]
            .map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
        </div>
        <div className="admin-cols">
          <section><h2>Tools (24h)</h2>
            <div className="tblwrap"><table className="tbl"><thead><tr><th>Tool</th><th>Calls</th><th>Errors</th><th>p95</th></tr></thead>
              <tbody>{byTool.map((r: any) => <tr key={r.tool}><td>{r.tool}</td><td>{n(r.n)}</td><td>{n(r.errs)}</td><td>{r.p95} ms</td></tr>)}</tbody></table></div>
          </section>
          <section><h2>Clients (24h)</h2>
            <div className="tblwrap"><table className="tbl"><thead><tr><th>Agent</th><th>Calls</th><th>Accts</th></tr></thead>
              <tbody>{byClient.map((r: any) => <tr key={r.agent_id ?? "none"}><td title={r.agent_id ?? ""}>{agentLabel(r.agent_id, r.client_name, null)}</td><td>{n(r.n)}</td><td>{n(r.accounts)}</td></tr>)}</tbody></table></div>
          </section>
        </div>
        <section><h2>Recent errors</h2>
          <div className="tblwrap"><table className="tbl"><thead><tr><th>When</th><th>Tool</th><th>Code</th><th>Agent</th><th>Detail</th></tr></thead>
            <tbody>{errors.map((r: any, i: number) => <tr key={i}><td>{t(r.ts)}</td><td>{r.tool}</td><td>{r.error_code}</td><td>{agentLabel(r.agent_id, null, null)}</td><td className="mono">{r.detail || "–"}</td></tr>)}</tbody></table></div>
        </section>
        <div className="admin-cols">
          <section><h2>Signups (14d)</h2>
            <div className="tblwrap"><table className="tbl"><tbody>{signups.map((r: any) => <tr key={r.day}><td>{r.day}</td><td>{n(r.n)}</td></tr>)}</tbody></table></div></section>
          <section><h2>Largest spaces</h2>
            <div className="tblwrap"><table className="tbl"><tbody>{big.map((r: any, i: number) => <tr key={i}><td>{r.email ?? "(no email)"}</td><td>{mb(r.bytes_used)}</td><td>{n(r.docs)} docs</td></tr>)}</tbody></table></div></section>
        </div>
      </main>
  );
}
