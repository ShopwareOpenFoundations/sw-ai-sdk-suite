// npm run setup, second step: turn the fresh shop into a project in use, without an agent run.
// 1. the project wiki, created the way sw-document-feature --setup creates it (plain Markdown flavor);
// 2. fixtures/project/: an accepted ADR on extension naming and the acceptance-test project sw-setup would create;
// 3. tests/acceptance/.env and its npm dependencies.
// Non-destructive: a file already in shopware-project/ is never overwritten.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(SUITE, '../../..', 'shopware-project');
const WIKI = join(ROOT, 'docs/project-wiki');
const SCAFFOLD = join(ROOT, '.claude/skills/sw-document-feature/reference/scaffold');
const CONTEXT = join(SUITE, 'fixtures/project');
const done = [];

const walk = (dir) => { const out = []; const go = (d) => { for (const e of readdirSync(d)) { const p = join(d, e); statSync(p).isDirectory() ? go(p) : out.push(relative(dir, p)); } }; go(dir); return out; };
const put = (rel, text) => { const p = join(ROOT, rel); if (existsSync(p)) return false; mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); return true; };

if (!existsSync(SCAFFOLD)) { console.error('sw-document-feature scaffold missing: is the SDK installed in shopware-project/?'); process.exit(2); }

// 1. Wiki
if (!existsSync(WIKI)) {
    const composer = JSON.parse(readFileSync(join(ROOT, 'composer.json'), 'utf8'));
    const name = !composer.name || composer.name.startsWith('shopware/') ? basename(ROOT) : composer.name;
    const lock = JSON.parse(readFileSync(join(ROOT, 'composer.lock'), 'utf8'));
    const core = [...lock.packages, ...(lock['packages-dev'] ?? [])].find((p) => p.name === 'shopware/core');
    const version = (core?.version ?? '').replace(/^[v^~]/, '').split('.').slice(0, 3).join('.');
    const values = { '{{PROJECT_NAME}}': name, '{{SHOPWARE_VERSION}}': version, '{{DATE}}': new Date().toISOString().slice(0, 10) };
    for (const f of walk(SCAFFOLD)) {
        if (f.startsWith('vanilla/') || f === '_config.yml') continue;
        const src = existsSync(join(SCAFFOLD, 'vanilla', f)) ? join(SCAFFOLD, 'vanilla', f) : join(SCAFFOLD, f);
        let text = readFileSync(src, 'utf8');
        for (const [k, v] of Object.entries(values)) text = text.split(k).join(v);
        put(join('docs/project-wiki', f), text);
    }
    done.push('project wiki (Shopware ' + version + ')');
}

// 2. Project context
for (const f of walk(CONTEXT)) {
    if (f === 'README.md') continue;
    if (put(f, readFileSync(join(CONTEXT, f), 'utf8'))) done.push(f);
}
// The ADR index lists every ADR between its markers (sw-document-feature, adr-promotion.md section 4).
const index = join(WIKI, 'adr/index.md');
const adrs = readdirSync(join(WIKI, 'adr')).filter((f) => f !== 'index.md' && f.endsWith('.md')).map((f) => {
    const fm = readFileSync(join(WIKI, 'adr', f), 'utf8').split('---')[1] ?? '';
    const get = (k) => (fm.match(new RegExp('^' + k + ':\\s*(.+)$', 'm')) ?? [])[1]?.trim() ?? '';
    return { f, date: get('date'), title: get('title'), status: get('status'), area: get('area') || 'platform' };
}).sort((a, b) => b.date.localeCompare(a.date));
const count = (s) => adrs.filter((a) => a.status === s).length;
const areas = [...new Set(adrs.map((a) => a.area))];
const toc = adrs.length ? [adrs.length + ' ADRs: accepted ' + count('accepted') + ' · superseded ' + count('superseded') + ' · deprecated ' + count('deprecated'), '',
    ...areas.flatMap((area) => ['#### ' + area, '| Date | ID | Title | Status | Feature |', '|---|---|---|---|---|',
        ...adrs.filter((a) => a.area === area).map((a) => '| ' + a.date + ' | ADR-' + a.f.replace(/^\d{4}-\d{2}-\d{2}-|\.md$/g, '') + ' | [' + a.title + '](' + a.f + ') | ' + a.status + ' | none |'), ''])].join('\n').trim() : '0 ADRs';
const text = readFileSync(index, 'utf8');
writeFileSync(index, text.replace(/(<!-- adr-toc:start -->\n)[\s\S]*?(\n<!-- adr-toc:end -->)/, (_, a, b) => a + toc + b));

// 3. Acceptance tests: .env from the shop URL, dependencies, git ignores.
const appUrl = (readFileSync(join(ROOT, '.env.local'), 'utf8').match(/^APP_URL=["']?([^"'\s]+)/m) ?? [])[1] ?? 'http://127.0.0.1:8000';
// The administrator init-shopware-project.sh creates (system:install --basic-setup).
if (put('tests/acceptance/.env', 'APP_URL="' + appUrl.replace(/\/?$/, '/') + '"\nSHOPWARE_ADMIN_USERNAME="admin"\nSHOPWARE_ADMIN_PASSWORD="shopware"\n')) done.push('tests/acceptance/.env');
if (!existsSync(join(ROOT, 'tests/acceptance/node_modules'))) {
    execFileSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: join(ROOT, 'tests/acceptance'), stdio: 'inherit' });
    done.push('tests/acceptance dependencies');
}
const gi = join(ROOT, '.gitignore');
const ignores = ['tests/acceptance/node_modules/', 'tests/acceptance/.env', 'tests/acceptance/test-results/'];
const have = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
const add = ignores.filter((l) => !have.split('\n').includes(l));
if (add.length) appendFileSync(gi, '\n# Acceptance-test project\n' + add.join('\n') + '\n');

console.log(done.length ? 'shopware-project/ set up: ' + done.join(', ') : 'shopware-project/ already set up');
