import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../../', import.meta.url));
const reports = {
  funnel: {
    accounts: `
      SELECT a.id, a.email, a.display_name, a.created_at,
             a.onboarding->>'step' AS onboarding_step,
             a.onboarding->>'done_at' AS done_at,
             a.onboarding->>'completed_at' AS completed_at,
             COALESCE(a.onboarding->'connected', '[]'::jsonb) AS connected_apps,
             (SELECT count(*) FROM agents g
               WHERE g.account_id = a.id AND g.agent_id NOT LIKE 'web%') AS agents,
             (SELECT count(*) FROM calls c WHERE c.account_id = a.id) AS calls,
             (SELECT count(*) FROM tool_calls t WHERE t.account_id = a.id) AS tool_calls,
             ARRAY(SELECT DISTINCT c.client_name FROM calls c
                    WHERE c.account_id = a.id AND c.client_name IS NOT NULL
                    ORDER BY c.client_name) AS client_names
      FROM accounts a
      ORDER BY a.created_at DESC, a.id
      LIMIT 100`,
  },
  user: {
    account: `
      SELECT id, email, display_name, created_at,
             onboarding->>'step' AS onboarding_step,
             onboarding->>'done_at' AS done_at,
             COALESCE(onboarding->'connected', '[]'::jsonb) AS connected_apps
      FROM accounts
      WHERE lower(email) = lower($1) OR id::text = $1
      ORDER BY (id::text = $1) DESC, created_at DESC, id
      LIMIT 1`,
    agents: `
      SELECT agent_id AS id, client_name, first_seen, last_seen
      FROM agents WHERE account_id = $1::uuid
      ORDER BY last_seen DESC, agent_id`,
    api_tokens: `
      SELECT id, client_label, created_at, revoked_at, expires_at, last_used_at
      FROM api_tokens WHERE account_id = $1::uuid
      ORDER BY created_at DESC, id`,
    calls_by_tool: `
      SELECT tool, count(*) AS calls
      FROM calls WHERE account_id = $1::uuid AND ts >= now() - interval '14 days'
      GROUP BY tool ORDER BY calls DESC, tool`,
  },
  // Product KPIs from docs/kpis.md. Real accounts only: $1 is a comma list of excluded emails (ADMIN_EMAILS and
  // KPI_EXCLUDE_EMAILS from the env file), and accounts used by demo, reviewer or eval clients are dropped.
  kpis: {
    product: `
      WITH real AS (
        SELECT a.id, a.created_at FROM accounts a
        WHERE NOT (lower(a.email) = ANY (string_to_array(lower($1), ',')))
          AND NOT EXISTS (SELECT 1 FROM calls x WHERE x.account_id = a.id
                AND x.client_name ~* '^(Spaces demo|Spaces scripted|Reviewer sample|rv(-|$))')),
      c AS (
        SELECT c.account_id, c.ts, c.tool, c.ok,
               CASE WHEN c.client_name ILIKE 'claude-code%' THEN 'claude-code'
                    WHEN c.client_name ILIKE 'Anthropic/%' THEN 'claude'
                    WHEN c.client_name ILIKE 'codex%' OR c.client_name ILIKE '%(Codex)%' THEN 'codex'
                    WHEN c.client_name ILIKE 'openai%' THEN 'chatgpt'
                    WHEN c.client_name ILIKE 'cursor%' THEN 'cursor'
                    WHEN c.client_name ILIKE '%grok%' THEN 'grok'
                    ELSE lower(c.client_name) END AS app
        FROM calls c JOIN real r ON r.id = c.account_id
        WHERE c.ok AND c.client_name IS NOT NULL),
      first AS (SELECT account_id, min(ts) AS first_ts FROM c GROUP BY account_id),
      apps AS (SELECT account_id, app, min(ts) AS first_ts FROM c GROUP BY account_id, app),
      week AS (SELECT * FROM c WHERE ts >= now() - interval '7 days' AND tool <> 'initialize')
      SELECT
        (SELECT count(*) FROM real) AS real_accounts,
        (SELECT count(*) FROM (SELECT account_id FROM week GROUP BY account_id
            HAVING count(DISTINCT app) >= 2 AND bool_or(tool IN ('get_context', 'search', 'read'))) n)
          AS north_star_weekly_cross_app_users,
        (SELECT count(DISTINCT account_id) FROM week) AS weekly_active_accounts,
        (SELECT count(*) FROM real WHERE created_at <= now() - interval '24 hours') AS activation_eligible,
        (SELECT count(*) FROM real r JOIN first f ON f.account_id = r.id
          WHERE r.created_at <= now() - interval '24 hours' AND f.first_ts <= r.created_at + interval '24 hours')
          AS activated_within_24h,
        (SELECT count(*) FROM first) AS ever_activated,
        (SELECT count(*) FROM first WHERE first_ts <= now() - interval '7 days') AS second_app_eligible,
        (SELECT count(*) FROM first f WHERE f.first_ts <= now() - interval '7 days'
            AND (SELECT count(*) FROM apps a WHERE a.account_id = f.account_id
                  AND a.first_ts <= f.first_ts + interval '7 days') >= 2) AS second_app_within_7d,
        (SELECT count(*) FROM first WHERE first_ts <= now() - interval '28 days') AS week4_eligible,
        (SELECT count(*) FROM first f WHERE f.first_ts <= now() - interval '28 days'
            AND EXISTS (SELECT 1 FROM c WHERE c.account_id = f.account_id AND c.tool <> 'initialize'
                  AND c.ts >= f.first_ts + interval '21 days' AND c.ts < f.first_ts + interval '28 days'))
          AS week4_retained,
        (SELECT count(*) FROM week WHERE tool IN ('get_context', 'search', 'read')) AS reads_7d,
        (SELECT count(*) FROM week WHERE tool IN ('remember', 'write')) AS saves_7d`,
    health: `
      SELECT count(*) AS calls_7d,
             count(*) FILTER (WHERE NOT ok) AS errors_7d,
             round(100.0 * count(*) FILTER (WHERE NOT ok) / nullif(count(*), 0), 2) AS error_rate_pct_7d,
             percentile_disc(0.95) WITHIN GROUP (ORDER BY latency_ms)
               FILTER (WHERE tool = 'get_context') AS get_context_p95_ms_7d
      FROM calls WHERE ts >= now() - interval '7 days' AND tool <> 'initialize'`,
  },
  usage: {
    signups_per_day: `
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS signups
      FROM accounts WHERE created_at >=
        ((now() AT TIME ZONE 'UTC')::date - 13)::timestamp AT TIME ZONE 'UTC'
      GROUP BY day ORDER BY day DESC`,
    calls_by_tool: `
      SELECT tool, count(*) AS calls
      FROM calls WHERE ts >= now() - interval '14 days'
      GROUP BY tool ORDER BY calls DESC, tool`,
    calls_by_client: `
      SELECT client_name, count(*) AS calls
      FROM calls WHERE ts >= now() - interval '14 days'
      GROUP BY client_name ORDER BY calls DESC, client_name`,
    librarian_month_to_date: `
      SELECT COALESCE(sum(cost_usd), 0) AS usd
      FROM librarian_runs WHERE started_at >=
        date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
  },
};

async function loadEnv() {
  const explicit = process.env.OPS_ENV_FILE || process.env.E2E_ENV_FILE;
  const files = explicit ? [explicit] : [`${root}.env.prod.readonly`, `${root}.secrets/prod.env`];
  for (const file of files) {
    try {
      return parseEnv(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (explicit) {
        console.error('The env file named by OPS_ENV_FILE or E2E_ENV_FILE was not found.');
        return 'missing-explicit';
      }
    }
  }
  return null;
}

function redact(value, envValues) {
  if (typeof value !== 'string') return value;
  let safe = value.replace(/\b(?:postgres(?:ql)?|neon):\/\/[^\s"'<>]+/gi, '[redacted]')
    .replace(/https:\/\/[^\s"'<>/]+\.neon\.tech[^\s"'<>]*/gi, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]')
    .replace(/\b(?:spc_|sk-|(?:api[_-]?key|ghp|xox[baprs])[_-])[A-Za-z0-9_-]+/gi, '[redacted]')
    .replace(/\b(?:api[_ -]?key|bearer)\s*[:=]?\s+[A-Za-z0-9_+/-]+={0,2}/gi, '[redacted]')
    .replace(/[A-Za-z0-9_+/-]{40,}={0,2}/g, '[redacted]');
  for (const secret of envValues) safe = safe.replaceAll(secret, '[redacted]');
  return safe;
}

async function select(endpoint, connectionString, query, params = []) {
  const statement = { query, params };
  const send = (body) => fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': connectionString },
    body: JSON.stringify(body),
  });
  let response = await send(statement);
  let result;
  if (response.ok) {
    result = await response.json();
  } else {
    await response.body?.cancel();
    // Neon also accepts a batch with a single statement.
    response = await send({ queries: [statement] });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status };
    }
    result = (await response.json()).results?.[0];
  }
  if (!Array.isArray(result?.rows)) throw new Error('Invalid query result');
  return { rows: result.rows };
}

async function main() {
  const [command, identity, ...extra] = process.argv.slice(2);
  if (!Object.hasOwn(reports, command) || extra.length || (command === 'user' ? !identity : identity !== undefined)) {
    console.error('Usage: node scripts/ops/inspect.mjs funnel|usage|kpis|user <email-or-uuid>');
    return 2;
  }

  const env = await loadEnv();
  if (!env || env === 'missing-explicit') {
    if (env !== 'missing-explicit') {
      console.error('No inspect env file found. Set OPS_ENV_FILE to a gitignored env file.');
    }
    return 2;
  }
  const connectionString = env.DATABASE_URL || env.DATABASE_URL_UNPOOLED;
  const connection = connectionString && new URL(connectionString);
  if (!connection || !['postgres:', 'postgresql:'].includes(connection.protocol) ||
    !connection.hostname.endsWith('.neon.tech')) {
    console.error('The inspect env file must contain a valid Neon DATABASE_URL or DATABASE_URL_UNPOOLED.');
    return 2;
  }

  const endpoint = `https://${connection.hostname}/sql`;
  const envValues = [...new Set(Object.values(env).filter((value) => value && value.length >= 12))].sort((a, b) => b.length - a.length);
  const output = {};
  let accountId;
  for (const [section, query] of Object.entries(reports[command])) {
    const excluded = [env.ADMIN_EMAILS, env.KPI_EXCLUDE_EMAILS].filter(Boolean).join(',').replace(/\s+/g, '');
    const params = command === 'user' ? [section === 'account' ? identity : accountId]
      : command === 'kpis' && section === 'product' ? [excluded] : [];
    const result = await select(endpoint, connectionString, query, params);
    if (result.status) {
      console.error(`Inspect query failed (HTTP ${result.status}).`);
      return 1;
    }
    output[section] = result.rows;
    if (section === 'account') {
      accountId = result.rows[0]?.id;
      if (!accountId) break;
    }
  }
  console.log(JSON.stringify(output, (_key, value) => {
    const redacted = redact(value, envValues);
    return typeof redacted === 'string' && /^-?\d+(?:\.\d+)?$/.test(redacted) ? Number(redacted) : redacted;
  }, 2));
  return 0;
}

try {
  process.exitCode = await main();
} catch {
  console.error('Inspect failed while reading configuration or querying Neon.');
  process.exitCode = 1;
}
