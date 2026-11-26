import { pathToFileURL } from 'node:url';

export const requiredChecks = [
  { url: 'https://mcp.spacesmem.com/health', check: 'mcp' },
  { url: 'https://spaces.stardust.builders/health', check: 'mcp' },
  { url: 'https://mcp.stardust.builders/health', check: 'mcp' },
  { url: 'https://spacesmem.com/', check: 'website' },
  { url: 'https://stardust.builders/', check: 'redirect' },
];

export async function probe(url, check = 'reachability') {
  try {
    const response = await fetch(url, {
      redirect: check === 'redirect' ? 'follow' : 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    const { status } = response;
    if (check === 'mcp' && response.ok) {
      const body = await response.json().catch(() => null);
      const ok = body?.ok === true && (!Object.hasOwn(body, 'db') || body.db === 'up');
      return { ok, detail: ok ? String(status) : `${status}, invalid or unhealthy MCP response` };
    }
    await response.body?.cancel();
    if (check === 'redirect') {
      let host = '';
      try { host = new URL(response.url).hostname; } catch {}
      const ok = status === 200 && host === 'spacesmem.com';
      return {
        ok,
        detail: ok ? String(status) : `${status}, did not reach spacesmem.com`,
        finalUrl: response.url,
      };
    }
    const ok = check === 'reachability' ? status >= 200 && status < 400 : status === 200 && check !== 'mcp';
    return { ok, detail: String(status), finalUrl: response.url };
  } catch {
    return { ok: false, detail: 'request failed or timed out' };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await Promise.all(requiredChecks.map(async ({ url, check }) => ({
    url, ...await probe(url, check),
  })));
  for (const { url, ok, detail } of results) console.log(`${ok ? 'PASS' : 'FAIL'} ${url} (${detail})`);
  if (results.some(({ ok }) => !ok)) process.exitCode = 1;
}
