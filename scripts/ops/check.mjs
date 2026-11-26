import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { probe, requiredChecks } from './health.mjs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const exists = (path) => existsSync(new URL(path, root));
const skills = ['deploy', 'run-e2e', 'prod-inspect', 'listings-status'];
const e2eScripts = ['e2e', 'e2e:prod', 'e2e:local', 'e2e:cleanup', 'e2e:harness', 'e2e:typecheck'];
const ids = {
  team: 'team_DTWQH9jTcdOZnxn3QBBwPhiS',
  spaces: 'prj_807mzItUaPwoEEK0hCvfdtuKOnkO',
  'spaces-web': 'prj_AP107knEEczRbkQtscgojMFGeVwv',
};
const mcpHosts = new Set([
  'mcp.spacesmem.com', 'spaces.stardust.builders', 'mcp.stardust.builders', 'spaces-phi-nine.vercel.app',
]);
const hosts = [
  'spacesmem.com', 'www.spacesmem.com', 'mcp.spacesmem.com', 'stardust.builders',
  'www.stardust.builders', 'spaces.stardust.builders', 'mcp.stardust.builders',
  'spaces-phi-nine.vercel.app', 'spaces-web-nine.vercel.app',
];
const localOnly = process.argv.includes('--local');
const count = { pass: 0, fail: 0, skip: 0 };

function report(status, label) {
  count[status]++;
  if (status !== 'pass') console.log(`${status.toUpperCase()} ${label}`);
}

async function filesUnder(path) {
  if (!exists(path)) return [];
  const entries = await readdir(new URL(`${path}/`, root), { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const child = `${path}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(child) : [child];
  }));
  return files.flat();
}

const hasE2e = exists('e2e/');
if (!hasE2e) report('skip', 'e2e suite not in this checkout');
const skillFiles = skills.map((skill) => `.claude/skills/${skill}/SKILL.md`);
for (const file of [...skillFiles, 'docs/ops/README.md', 'docs/ops/listings.md']) {
  report(exists(file) ? 'pass' : 'fail', file);
}

const [rootPackage, webPackage, skillPaths, opsPaths] = await Promise.all([
  read('package.json').then(JSON.parse),
  read('web/package.json').then(JSON.parse),
  filesUnder('.claude/skills'),
  filesUnder('docs/ops'),
]);
const opsScripts = {
  'ops:check': 'scripts/ops/check.mjs',
  'ops:health': 'scripts/ops/health.mjs',
  'ops:inspect': 'scripts/ops/inspect.mjs',
  'ops:listings': 'scripts/ops/listings.mjs',
};
for (const [name, path] of Object.entries(opsScripts)) {
  report(exists(path) && rootPackage.scripts?.[name] === `node ${path}`
    ? 'pass' : 'fail', `missing or mismatched script ${name} (${path})`);
}

const files = [
  'AGENTS.md', 'CLAUDE.md',
  ...skillPaths.filter((file) => file.endsWith('/SKILL.md')),
  ...opsPaths.filter((file) => file.endsWith('.md')),
];
const pathPattern = /^(?:(?:docs|scripts|e2e|\.claude|migrations|legal|src|web|api)\/[\w./-]*|AGENTS\.md|CLAUDE\.md|package\.json)$/;
const links = new Set();
const hostPattern = new RegExp(`(?<![\\w.@/-])(?:${hosts.map((host) => host.replaceAll('.', '\\.')).join('|')})(?![\\w.-])`, 'g');

for (const file of files) {
  const content = await read(file);
  for (const [, web, name] of content.matchAll(/(cd\s+web\s*&&\s*)?npm run ([\w:-]+)/g)) {
    if (!hasE2e && e2eScripts.includes(name)) continue;
    const pkg = web ? webPackage : rootPackage;
    report(Object.hasOwn(pkg.scripts ?? {}, name) ? 'pass' : 'fail', `${file} references missing npm script ${name}`);
  }
  for (const [, path] of content.matchAll(/`([^`\n]+)`/g)) {
    if (!pathPattern.test(path) || (!hasE2e && path.startsWith('e2e/'))) continue;
    // AGENTS.md uses this placeholder to describe the migration naming convention.
    const present = path === 'migrations/NNN_name.sql'
      ? (await readdir(new URL('migrations/', root)).catch(() => [])).some((name) => /^\d{3}_[\w-]+\.sql$/.test(name))
      : exists(path);
    report(present ? 'pass' : 'fail', `${file} references missing path ${path}`);
  }
  for (const match of content.matchAll(/https:\/\/[^\s`"'<>()[\],;]+/g)) {
    const candidate = match[0].replace(/[.!?]+$/, '');
    try {
      const url = new URL(candidate);
      if (hosts.includes(url.hostname) && !url.username && !url.password) {
        url.hash = '';
        url.search = '';
        if (mcpHosts.has(url.hostname) && ['/', '/mcp'].includes(url.pathname)) url.pathname = '/health';
        links.add(url.href);
      }
    } catch {
      report('fail', `${file} contains an invalid HTTPS URL`);
    }
  }
  const withoutUrls = content.replace(/https:\/\/[^\s`"'<>()[\],;]+/g, '');
  for (const [host] of withoutUrls.matchAll(hostPattern)) {
    links.add(`https://${host}${mcpHosts.has(host) ? '/health' : '/'}`);
  }
  if (file.startsWith('.claude/') || file.startsWith('docs/ops/')) {
    for (const [id] of content.matchAll(/\b(?:team|prj)_[\w-]+/g)) {
      report(Object.values(ids).includes(id) ? 'pass' : 'fail', `${file} contains an unexpected Vercel ID`);
    }
  }
  if (file === skillFiles[0] || file === 'docs/ops/README.md') {
    report(content.includes(ids.team) ? 'pass' : 'fail', `${file} is missing the expected team ID`);
  }
  if (file.startsWith('.claude/') || file.startsWith('docs/ops/')) {
    for (const line of content.split('\n')) {
      const project = line.match(/(?:name `|^\| )(spaces(?:-web)?)(?:`| \|)/)?.[1];
      const projectIds = line.match(/\bprj_[\w-]+/g) ?? [];
      if (project && (projectIds.length || file === skillFiles[0] || file === 'docs/ops/README.md')) {
        report(projectIds.length === 1 && projectIds[0] === ids[project] ? 'pass' : 'fail',
          `${file} has a missing or mismatched ID for ${project}`);
      }
    }
    if (file === skillFiles[0] || file === 'docs/ops/README.md') {
      for (const project of ['spaces', 'spaces-web']) {
        report(content.includes(ids[project]) ? 'pass' : 'fail', `${file} is missing the ID for ${project}`);
      }
    }
  }
}
if (hasE2e) {
  for (const name of e2eScripts) {
    report(Object.hasOwn(rootPackage.scripts ?? {}, name) ? 'pass' : 'fail', `missing npm script ${name}`);
  }
}

if (localOnly) {
  report('skip', 'live HTTP probes skipped (--local)');
} else {
  for (const { url } of requiredChecks) links.delete(url);
  const checks = [...links].map((url) => ({
    url, check: mcpHosts.has(new URL(url).hostname) && new URL(url).pathname === '/health' ? 'mcp' : 'reachability',
  })).concat(requiredChecks);
  const results = await Promise.all(checks.map(async ({ url, check }) => ({ url, check, ...await probe(url, check) })));
  for (const { url, check, ok, detail } of results) report(ok ? 'pass' : 'fail', `${url} (${check}, ${detail})`);
}
console.log(`Ops check: ${count.pass} pass / ${count.fail} fail / ${count.skip} skip`);
if (count.fail) process.exitCode = 1;
