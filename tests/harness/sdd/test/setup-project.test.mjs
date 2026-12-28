// npm run setup: argument handling, and runs on a fake project in a temporary folder. No shop, no agent, no npm install.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '../lib/setup-project.mjs');
const setup = (args, cwd) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });

test('unknown arguments and a missing value stop with the usage line', () => {
    for (const args of [['--nope'], ['shop'], ['--project'], ['--project=']]) {
        const r = setup(args);
        assert.equal(r.status, 2, args.join(' '));
        assert.match(r.stderr, /^usage: .*--project DIR/, args.join(' '));
    }
});

test('--project is resolved from the working directory and named in the message', (t) => {
    const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'sdd-setup-')));
    t.after(() => rmSync(tmp, { recursive: true, force: true }));
    const r = setup(['--project', 'shop'], tmp);
    assert.equal(r.status, 2, r.stderr);
    assert.ok(r.stderr.includes('No Shopware project at ' + join(tmp, 'shop') + ':'), r.stderr);
    assert.ok(!existsSync(join(tmp, 'shop')));
});

// An installer copy with a wiki scaffold, and node_modules so that setup skips npm install. PATH holds no claude CLI.
function fakeProject(t, files) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'sdd-setup-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const skill = '.claude/skills/sw-document-feature/';
    const all = { 'composer.json': '{}', [skill + 'SKILL.md']: '', [skill + 'reference/scaffold/index.md']: '', 'tests/acceptance/node_modules/.keep': '', ...files };
    for (const [rel, text] of Object.entries(all)) {
        mkdirSync(dirname(join(root, rel)), { recursive: true });
        writeFileSync(join(root, rel), text);
    }
    const env = { ...process.env, PATH: join(root, 'bin'), HOME: root };
    delete env.STOREFRONT_URL;
    const r = spawnSync(process.execPath, [SCRIPT, '--project', root], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    return { out: r.stdout, read: (rel) => readFileSync(join(root, rel), 'utf8') };
}

test('an existing ADR index stays as it is and the added ADR is reported as not listed', (t) => {
    const index = '# Own index\n<!-- adr-toc:start -->\nown table\n<!-- adr-toc:end -->\n';
    const p = fakeProject(t, { 'docs/project-wiki/adr/index.md': index });
    assert.equal(p.read('docs/project-wiki/adr/index.md'), index);
    assert.match(p.out, /ADR is not listed in the existing/);
});

test('an existing wiki without an ADR index does not stop setup', (t) => {
    const p = fakeProject(t, { 'docs/project-wiki/index.md': '' });
    assert.match(p.out, /ADR is not listed in the existing/);
});

test('APP_URL only in .env ends up in tests/acceptance/.env', (t) => {
    const p = fakeProject(t, { '.env': 'APP_URL=http://shop.test:8123\n', 'docs/project-wiki/adr/index.md': '' });
    assert.match(p.read('tests/acceptance/.env'), /^APP_URL="http:\/\/shop\.test:8123\/"$/m);
});
