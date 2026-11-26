import { readFile } from 'node:fs/promises';
import { probe, requiredChecks } from './health.mjs';

const root = new URL('../../', import.meta.url);
const canonicalWebsite = 'https://spacesmem.com';
const supportEmail = 'support@stardust.builders';
const webFields = {
  website: '/', docs: '/docs', privacy: '/privacy', terms: '/terms', support_url: '/docs#support',
};

function parseListings(markdown) {
  const fence = markdown.match(/^```yaml[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/m);
  const lines = fence?.[1].trim().split(/\r?\n/);
  if (lines?.shift() !== 'listings:') throw new Error('Missing listings block');
  const listings = [];
  for (const line of lines) {
    const match = /^(  - |    )([a-z_]+): (.+)$/.exec(line);
    if (!match) throw new Error('Invalid listings record');
    const [, indent, key, raw] = match;
    if (indent === '  - ') listings.push({});
    const record = listings.at(-1);
    if (!record || Object.hasOwn(record, key)) throw new Error('Invalid listings field');
    record[key] = /^(?:null|true|false|")/.test(raw) ? JSON.parse(raw) : raw;
  }
  if (!listings.length || listings.some(({ store, status, confirmed }) =>
    !store || !status || typeof confirmed !== 'boolean')) throw new Error('Incomplete listings block');
  for (const listing of listings) {
    for (const field of ['mcp_url', ...Object.keys(webFields)]) {
      if (!listing[field]) continue;
      const url = new URL(listing[field]);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid listing URL');
    }
  }
  return listings;
}

async function loadListings() {
  try {
    return parseListings(await readFile(new URL('docs/ops/listings.md', root), 'utf8'));
  } catch {
    console.error('FAIL docs/ops/listings.md is unreadable or has an invalid listings block');
    process.exitCode = 1;
    return [];
  }
}

const listings = await loadListings();
const checks = new Map();
function check(url, mode) {
  const key = `${mode} ${url}`;
  if (!checks.has(key)) checks.set(key, probe(url, mode));
  return checks.get(key);
}

const required = requiredChecks.filter(({ url }) =>
  ['mcp.spacesmem.com', 'spaces.stardust.builders', 'spacesmem.com'].includes(new URL(url).hostname));
const live = Promise.all(required.map(async ({ url, check: mode }) => ({ url, ...await check(url, mode) })));
const rows = await Promise.all(listings.map(async (listing) => {
  const targets = Object.entries(webFields)
    .filter(([field]) => listing[field])
    .map(([field, path]) => [field, listing[field], new URL(path, canonicalWebsite).href, 'redirect']);
  if (listing.mcp_url) targets.unshift(['MCP', new URL('/health', listing.mcp_url).href, null, 'mcp']);
  const details = await Promise.all(targets.map(async ([field, url, canonical, mode]) => {
    const result = await check(url, mode);
    const canonicalResult = canonical && await check(canonical, mode);
    if (!result.ok || (canonicalResult && !canonicalResult.ok)) process.exitCode = 1;
    const linkDrift = canonical && result.ok && canonicalResult.ok && result.finalUrl !== canonicalResult.finalUrl;
    return `${field} ${result.ok ? result.detail : `FAIL (${result.detail})`}${linkDrift ? ' (differs from canonical)' : ''}`;
  }));
  if (listing.website && new URL(listing.website).hostname === 'stardust.builders') {
    details.push('expected drift to spacesmem.com');
  }
  if (listing.support_email !== supportEmail) details.push('support email differs from canonical');
  return [listing.store, listing.status, listing.confirmed ? listing.mcp_url : 'unconfirmed', details.join(', ')];
}));

console.log('Store | Status | Submitted MCP | Live checks');
for (const row of rows) console.log(row.join(' | '));
console.log('Keep listing metadata fixed during review unless Michael approves a change.');
for (const { url, ok, detail } of await live) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${url} (${detail})`);
  if (!ok) process.exitCode = 1;
}

for (const file of ['legal/privacy.md', 'legal/terms.md']) {
  const content = await readFile(new URL(file, root), 'utf8').catch(() => '');
  if (!content.includes(supportEmail)) {
    const required = file === 'legal/privacy.md';
    console.log(`${required ? 'FAIL' : 'WARN'} ${file} is missing ${supportEmail}`);
    if (required) process.exitCode = 1;
  }
}
