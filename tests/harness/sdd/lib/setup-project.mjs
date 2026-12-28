// npm run setup [-- --project DIR]: prepares test data in an existing Shopware project with the harness installed, without an agent run.
// DIR defaults to shopware-project/.
// It creates no project and installs nothing of the harness: that is the operator's step.
// 1. the project wiki, created the way sw-document-feature --setup creates it (plain Markdown flavor);
// 2. fixtures/project/: an accepted ADR on extension naming and the acceptance-test project sw-setup would create;
// 3. tests/acceptance/.env and its npm dependencies.
// The wiki scaffold comes from the installation that is found: installer copy or plugin sw.
// Non-destructive: a file already in the project is never overwritten.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { detectInstall } from './install.mjs';
import { storefront } from './shopware.mjs';

const SUITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node lib/setup-project.mjs [--project DIR]';
const usage = () => { console.error(USAGE); process.exit(2); };
let opt;
try { ({ values: opt } = parseArgs({ options: { project: { type: 'string' }, help: { type: 'boolean', default: false } } })); } catch { usage(); }
if (opt.help) { console.log(USAGE); process.exit(0); }
if (opt.project === '') usage();
const ROOT = resolve(opt.project ?? join(SUITE, '../../..', 'shopware-project'));
const WIKI = join(ROOT, 'docs/project-wiki');
const CONTEXT = join(SUITE, 'fixtures/project');
const done = [];

const walk = (dir) => { const out = []; const go = (d) => { for (const e of readdirSync(d)) { const p = join(d, e); statSync(p).isDirectory() ? go(p) : out.push(relative(dir, p)); } }; go(dir); return out; };
const put = (rel, text) => { const p = join(ROOT, rel); if (existsSync(p)) return false; mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); return true; };

const stop = (message) => { console.error(message + ' (tests/harness/sdd/README.md, Before a run)'); process.exit(2); };
if (!existsSync(join(ROOT, 'composer.json'))) stop('No Shopware project at ' + ROOT + ': create it first');
let pluginList = null;
try { pluginList = JSON.parse(execFileSync('claude', ['plugin', 'list', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { /* no claude CLI */ }
const install = ['claude', 'codex'].map((agent) => detectInstall({ root: ROOT, agent, pluginList })).find((i) => i.mode);
if (!install) stop('The harness is not installed in ' + ROOT + ': run its installer, or enable the plugin sw for the project');
const SCAFFOLD = join(install.skillsDir, 'sw-document-feature/reference/scaffold');
if (!existsSync(SCAFFOLD)) stop('The installed sw-document-feature skill has no wiki scaffold: ' + SCAFFOLD);

// 1. Wiki
const newWiki = !existsSync(WIKI);
if (newWiki) {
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
let unlisted = false;
for (const f of walk(CONTEXT)) {
    if (f === 'README.md') continue;
    if (!put(f, readFileSync(join(CONTEXT, f), 'utf8'))) continue;
    done.push(f);
    if (!newWiki && join(ROOT, f).startsWith(join(WIKI, 'adr') + sep)) unlisted = true;
}
// The ADR index lists every ADR between its markers (sw-document-feature, adr-promotion.md section 4). A project's own wiki stays as it is.
if (newWiki) {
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
}

// 3. Acceptance tests: .env from the shop URL, dependencies, git ignores.
// The default administrator of system:install --basic-setup.
if (put('tests/acceptance/.env', 'APP_URL="' + storefront(ROOT).replace(/\/?$/, '/') + '"\nSHOPWARE_ADMIN_USERNAME="admin"\nSHOPWARE_ADMIN_PASSWORD="shopware"\n')) done.push('tests/acceptance/.env');
if (!existsSync(join(ROOT, 'tests/acceptance/node_modules'))) {
    execFileSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: join(ROOT, 'tests/acceptance'), stdio: 'inherit' });
    done.push('tests/acceptance dependencies');
}
const gi = join(ROOT, '.gitignore');
const ignores = ['tests/acceptance/node_modules/', 'tests/acceptance/.env', 'tests/acceptance/test-results/'];
const have = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
const add = ignores.filter((l) => !have.split('\n').includes(l));
if (add.length) appendFileSync(gi, '\n# Acceptance-test project\n' + add.join('\n') + '\n');

console.log((done.length ? ROOT + ' set up: ' + done.join(', ') : ROOT + ' already set up')
    + (unlisted ? '. The added ADR is not listed in the existing docs/project-wiki/adr/index.md' : ''));
