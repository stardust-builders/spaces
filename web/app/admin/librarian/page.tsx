import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { ActionForm, SubmitButton } from "@/components/ui/client";
import { saveLibrarianSettings } from "./actions";
import { DEFAULT_MODEL, LIBRARIAN, librarianConfig } from "../../../../src/librarian-config";

export const metadata = { title: "Librarian · Spaces admin" };

const usd = (x: any, digits = 2) => {
  const v = Number(x ?? 0);
  return v > 0 && v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(digits)}`;
};
const n = (x: any) => Number(x ?? 0).toLocaleString("en-US");
const t = (d: any) => (d ? new Date(d).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" }) : "–");
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((100 * a) / b)) : 0);

/** Models worth trying (AI Gateway list prices per million tokens, Nov 2026); the first one won the librarian eval. */
const SUGGESTED = [
  ["zai/glm-5.3-flash", "GLM 5.3 Flash · $0.15 in / $0.50 out · eval winner (Nov 2026)"],
  ["deepseek/deepseek-v4-flash", "DeepSeek V4 Flash · $0.13 in / $0.26 out · too slow in the eval (>5 min)"],
  ["zai/glm-5.3-flashx", "GLM 5.3 FlashX · $0.37 in / $1.25 out"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 (Anthropic API) · $0.10 in / $0.50 out"],
  ["zai/glm-5.3", "GLM 5.3 · $1.40 in / $4.40 out"],
] as const;

/** Gateway credit balance, when this deployment has an AI Gateway key. Never blocks the page for long. */
async function gatewayCredits(): Promise<{ balance: number; used: number } | null> {
  const key = process.env.AI_GATEWAY_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch("https://ai-gateway.vercel.sh/v1/credits", { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(3000), cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return { balance: Number(j.balance), used: Number(j.total_used) };
  } catch { return null; }
}

/** Librarian spend, caps and settings. Owner connection; metadata only (no note text exists in these tables). */
export default async function Librarian() {
  await requireAdmin("/admin/librarian");
  const d = db();
  const [{ ready }] = await d.query<{ ready: boolean }>("select to_regclass('librarian_runs') is not null and to_regclass('librarian_settings') is not null ready");
  if (!ready) {
    return <main id="main" className="admin-lib"><h1>Librarian</h1>
      <p className="card admin-lib-note">Migration 008 isn&apos;t applied yet, so the librarian can&apos;t run and has nothing to show. Apply it, then come back here to switch it on.</p></main>;
  }
  const cfg = await librarianConfig(d);
  const [[row], [month], [today], days, spaces, runs, credits] = await Promise.all([
    d.query("select * from librarian_settings where id=1"),
    d.query(`select coalesce(sum(cost_usd),0) usd, count(*) runs, coalesce(sum(calls),0) calls, count(*) filter (where status='error') errors,
              count(*) filter (where error like '%budget') capped, bool_and(cost_reported) filter (where calls > 0) reported
              from librarian_runs where started_at >= date_trunc('month', now())`),
    d.query("select coalesce(sum(cost_usd),0) usd, count(*) runs from librarian_runs where started_at >= date_trunc('day', now())"),
    d.query(`select to_char(date_trunc('day', started_at), 'YYYY-MM-DD') day_utc, count(*) runs, sum(calls) calls, sum(input_tokens + cache_read_tokens) input_tokens,
              sum(output_tokens) output_tokens, sum(cost_usd) usd, count(*) filter (where status='error') errors
              from librarian_runs where started_at > now() - interval '30 days' group by 1 order by 1 desc`),
    d.query(`select a.email, r.space_id, count(*) runs, sum(r.cost_usd) usd_month,
              coalesce(sum(r.cost_usd) filter (where r.started_at >= date_trunc('day', now())),0) usd_today,
              max(r.started_at) last_run, (array_agg(r.error order by r.started_at desc))[1] last_error
              from librarian_runs r join accounts a on a.id=r.account_id
              where r.started_at >= date_trunc('month', now()) group by a.email, r.space_id order by usd_month desc limit 50`),
    d.query(`select r.started_at, a.email, r.trigger, r.model, r.status, r.error, r.calls, r.input_tokens + r.cache_read_tokens input_tokens, r.output_tokens,
              r.cost_usd, r.cost_reported, r.refiled, r.summarized, r.superseded, r.topics_created, r.merged, r.finished, r.archived, r.profile_rebuilt,
              extract(epoch from (coalesce(r.finished_at, now()) - r.started_at))::int secs
              from librarian_runs r join accounts a on a.id=r.account_id order by r.started_at desc limit 25`),
    gatewayCredits(),
  ]);
  const spent = Number(month.usd), spentToday = Number(today.usd);
  const avg = Number(month.runs) ? spent / Number(month.runs) : 0;
  const src = (k: keyof typeof cfg.source) => (cfg.source[k] === "env" ? " (default)" : "");

  return (
    <main id="main" className="admin-lib">
      <div className="admin-h"><div><h1>Librarian</h1>
        <p className="mut sm">Background tidying: files Unsorted notes, writes topic summaries, marks outdated notes. Times UTC · costs from AI Gateway when it reports them, else estimated from list prices.</p></div></div>

      <div className={`card admin-lib-status${cfg.enabled ? " on" : ""}`}>
        <b>{cfg.enabled ? "On" : "Off"}{src("enabled")}</b>
        <span>Model <code>{cfg.model}</code>{src("model")} · runs after {cfg.minNotes} new notes{src("minNotes")} and once a day</span>
        {process.env.LIBRARIAN === "off" && <span>LIBRARIAN=off is set on this project: it overrides the switch below.</span>}
      </div>

      <div className="kpis admin-lib-kpis">
        {[
          ["This month", `${usd(spent)} of ${usd(cfg.monthlyUsd)}`, pct(spent, cfg.monthlyUsd)],
          ["Today", usd(spentToday), null],
          ["Runs this month", n(month.runs), null],
          ["Avg per run", usd(avg, 4), null],
          ["Errors this month", n(month.errors), null],
          ["Stopped at a cap", n(month.capped), null],
          ...(credits ? [["AI Gateway credits", `${usd(credits.balance)} left`, null]] : []),
        ].map(([k, v, p]) => (
          <div key={String(k)}><span>{k}</span><b>{v}</b>{typeof p === "number" && <span className="meter" role="img" aria-label={`${p}% of the monthly cap`}><span style={{ width: `${p}%` }} /></span>}</div>
        ))}
      </div>
      {month.reported === false && <p className="mut sm">Some costs this month are estimates (the provider didn&apos;t report a figure).</p>}

      <section>
        <h2>Settings</h2>
        <ActionForm action={saveLibrarianSettings} className="card admin-lib-form" aria-label="Librarian settings">
          <div className="field">
            <label htmlFor="lib-enabled">Librarian</label>
            <select className="select" id="lib-enabled" name="enabled" defaultValue={row?.enabled === true ? "on" : row?.enabled === false ? "off" : "env"}>
              <option value="on">On</option>
              <option value="off">Off</option>
              <option value="env">Default ({LIBRARIAN.enabled ? "on" : "off"}, from LIBRARIAN)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="lib-model">Model</label>
            <input className="input" id="lib-model" name="model" list="lib-models" defaultValue={row?.model ?? ""} placeholder={`${LIBRARIAN.model} (default)`} autoComplete="off" spellCheck={false} />
            <datalist id="lib-models">{SUGGESTED.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</datalist>
            <small className="mut">Ids with a slash go through AI Gateway, zero-data-retention providers only. Default: {DEFAULT_MODEL}.</small>
          </div>
          <div className="field">
            <label htmlFor="lib-monthly">Monthly cap, all spaces ($)</label>
            <input className="input" id="lib-monthly" name="monthly_usd" inputMode="decimal" defaultValue={row?.monthly_usd ?? ""} placeholder={`${LIBRARIAN.monthlyUsd} (default)`} />
          </div>
          <div className="field">
            <label htmlFor="lib-space-day">Per space, per day ($)</label>
            <input className="input" id="lib-space-day" name="space_daily_usd" inputMode="decimal" defaultValue={row?.space_daily_usd ?? ""} placeholder={`${LIBRARIAN.spaceDailyUsd} (default)`} />
          </div>
          <div className="field">
            <label htmlFor="lib-space-month">Per space, per month ($)</label>
            <input className="input" id="lib-space-month" name="space_monthly_usd" inputMode="decimal" defaultValue={row?.space_monthly_usd ?? ""} placeholder={`${LIBRARIAN.spaceMonthlyUsd} (default)`} />
          </div>
          <div className="field">
            <label htmlFor="lib-min">New notes before a run</label>
            <input className="input" id="lib-min" name="min_notes" inputMode="numeric" defaultValue={row?.min_notes ?? ""} placeholder={`${LIBRARIAN.minNotes} (default)`} />
          </div>
          <div className="admin-lib-save">
            <SubmitButton pendingText="Saving…">Save</SubmitButton>
            <small className="mut">Leave a field blank to use the default. Caps are checked before every model call.{row?.updated_at ? ` Last changed ${t(row.updated_at)}.` : ""}</small>
          </div>
        </ActionForm>
      </section>

      <div className="admin-cols">
        <section><h2>Spaces this month</h2>
          <div className="tblwrap"><table className="tbl"><thead><tr><th>Account</th><th>Runs</th><th>Month</th><th>Today</th><th>Last run</th></tr></thead>
            <tbody>{spaces.length ? spaces.map((r: any) => {
              const capped = Number(r.usd_month) >= cfg.spaceMonthlyUsd || Number(r.usd_today) >= cfg.spaceDailyUsd;
              return <tr key={r.space_id}><td>{r.email ?? "(no email)"}{capped && <span className="admin-lib-tag">at cap</span>}</td><td>{n(r.runs)}</td>
                <td>{usd(r.usd_month)} <span className="mut">/ {usd(cfg.spaceMonthlyUsd)}</span></td><td>{usd(r.usd_today)}</td>
                <td>{t(r.last_run)}{r.last_error ? <span className="mut"> · {r.last_error}</span> : null}</td></tr>;
            }) : <tr><td colSpan={5} className="mut">No runs this month.</td></tr>}</tbody></table></div>
        </section>
        <section><h2>Last 30 days</h2>
          <div className="tblwrap"><table className="tbl"><thead><tr><th>Day</th><th>Runs</th><th>Tokens in / out</th><th>Cost</th></tr></thead>
            <tbody>{days.length ? days.map((r: any) => <tr key={r.day_utc}><td>{r.day_utc}</td><td>{n(r.runs)}{Number(r.errors) ? <span className="mut"> ({n(r.errors)} failed)</span> : null}</td>
              <td>{n(r.input_tokens)} / {n(r.output_tokens)}</td><td>{usd(r.usd, 4)}</td></tr>) : <tr><td colSpan={4} className="mut">Nothing yet.</td></tr>}</tbody></table></div>
        </section>
      </div>

      <section><h2>Recent runs</h2>
        <div className="tblwrap"><table className="tbl"><thead><tr><th>When</th><th>Account</th><th>Trigger</th><th>Model</th><th>Result</th><th>Calls</th><th>Tokens in / out</th><th>Cost</th><th>Status</th></tr></thead>
          <tbody>{runs.length ? runs.map((r: any, i: number) => <tr key={i}>
            <td>{t(r.started_at)}</td><td>{r.email ?? "(no email)"}</td><td>{r.trigger}</td><td className="mono">{r.model}</td>
            <td>{[r.refiled && `${r.refiled} filed`, r.summarized && `${r.summarized} summarized`, r.superseded && `${r.superseded} outdated`, r.topics_created && `${r.topics_created} new topics`, r.merged && `${r.merged} merged`, r.finished && `${r.finished} done`, r.archived && `${r.archived} archived`, r.profile_rebuilt && "profile rebuilt"].filter(Boolean).join(", ") || "–"}</td>
            <td>{n(r.calls)}</td><td>{n(r.input_tokens)} / {n(r.output_tokens)}</td><td>{usd(r.cost_usd, 4)}{r.calls > 0 && !r.cost_reported ? <span className="mut"> est.</span> : null}</td>
            <td>{r.status}{r.error ? <span className="mut"> · {r.error}</span> : null} <span className="mut">({r.secs}s)</span></td></tr>)
            : <tr><td colSpan={9} className="mut">No runs yet.</td></tr>}</tbody></table></div>
      </section>
    </main>
  );
}
