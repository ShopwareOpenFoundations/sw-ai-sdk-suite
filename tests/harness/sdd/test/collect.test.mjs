// collect.mjs interrupted while it runs, on a fake project in a temporary folder with stub commands. No shop, no agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../lib/analyze.mjs';
import { SDD_SKILLS } from '../lib/stages.mjs';

const SUITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';

// The claude stub edits a user file, creates a plugin, starts a child in a process group of its own and never ends.
const CLAUDE = String.raw`#!/usr/bin/env node
const { spawn } = require('node:child_process');
const { appendFileSync, mkdirSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('0.0.0 (stub)'); process.exit(0); }
if (args[0] === 'plugin') { console.log('[]'); process.exit(0); }
if (process.env.STUB_QUICK) process.exit(0);
writeFileSync('specs/user.md', 'edited by the agent');
mkdirSync('custom/plugins/Stub', { recursive: true });
writeFileSync('custom/plugins/Stub/composer.json', JSON.stringify({ name: 'x/stub', extra: { 'shopware-plugin-class': 'X\\Stub' } }));
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
appendFileSync(process.env.STUB_DIR + '/pids', process.pid + '\n' + child.pid + '\n');
writeFileSync(process.env.STUB_DIR + '/running', '');
setInterval(() => {}, 1000);
`;

const SHELL = {
    docker: ':',
    curl: 'echo 200',
    // The uninstall takes a moment, so that a signal can hit it.
    php: 'case "$*" in *plugin:uninstall*) : > "$STUB_DIR/uninstalling"; sleep 1; echo uninstalled >> "$STUB_DIR/calls" ;; *plugin:list*) echo "[]" ;; esac',
    composer: 'case "$*" in *require*) : > "$STUB_DIR/running"; sleep 2 ;; esac',
};

function fake(t) {
    const tmp = mkdtempSync(join(tmpdir(), 'sdd-collect-'));
    t.after(() => {
        for (const pid of pids(tmp)) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone, as it should be */ } }
        rmSync(tmp, { recursive: true, force: true });
    });
    const put = (p, text) => { mkdirSync(dirname(join(tmp, p)), { recursive: true }); writeFileSync(join(tmp, p), text); };
    const suite = join(tmp, 'repo/tests/harness/sdd');
    for (const p of ['lib', 'fixtures', 'collect.mjs', 'package.json']) cpSync(join(SUITE, p), join(suite, p), { recursive: true });
    put('shop/.agents/sw-agentic-harness.lock', JSON.stringify({ version: '0.0.0', agents: { 'claude-code': {} } }));
    for (const s of SDD_SKILLS) put('shop/.claude/skills/' + s + '/SKILL.md', '---\nname: ' + s + '\n---\n');
    put('shop/.mcp.json', '{"mcpServers":{}}');
    put('shop/docs/project-wiki/index.md', '# wiki');
    put('shop/vendor/shopware/core/composer.json', '{}');
    put('shop/composer.json', '{}');
    put('shop/specs/user.md', 'mine');
    mkdirSync(join(tmp, 'shop/custom/plugins'), { recursive: true });
    put('bin/claude', CLAUDE);
    for (const [name, body] of Object.entries(SHELL)) put('bin/' + name, '#!/bin/sh\n' + body + '\n');
    for (const name of readdirSync(join(tmp, 'bin'))) chmodSync(join(tmp, 'bin', name), 0o755);
    return { tmp, suite, shop: join(tmp, 'shop') };
}

const pids = (tmp) => existsSync(join(tmp, 'pids')) ? readFileSync(join(tmp, 'pids'), 'utf8').trim().split('\n').map(Number) : [];
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(path, run) {
    let ended = null;
    run?.done.then((r) => { ended = r; });
    for (let i = 0; i < 600 && !ended && !existsSync(path); i++) await new Promise((r) => setTimeout(r, 25));
    assert.ok(existsSync(path), 'waited for ' + path + (ended ? '\n' + ended.output : ''));
}

function collect({ tmp, suite, shop, env = {} }, ...args) {
    // Its own process group, like a command in a terminal: a signal to the group is what Ctrl-C does.
    const child = spawn(process.execPath, [join(suite, 'collect.mjs'), '--project', shop, ...args], {
        detached: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PATH: join(tmp, 'bin') + ':' + process.env.PATH, STUB_DIR: tmp, CLAUDE_CONFIG_DIR: join(tmp, 'claude'), STOREFRONT_URL: 'http://127.0.0.1:1', ...env },
    });
    let output = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { output += d; });
    return { child, done: new Promise((r) => child.on('close', (code) => r({ code, output }))) };
}

function evidenceOf(suite) {
    const dir = join(suite, '.runs', readdirSync(join(suite, '.runs'))[0]);
    return { dir, manifest: JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) };
}

test('Ctrl-C stops the agent with its children and restores once, a second one does not cut it off', { skip: windows, timeout: 60_000 }, async (t) => {
    const f = fake(t);
    const run = collect(f), { child, done } = run;
    await until(join(f.tmp, 'running'), run);
    process.kill(-child.pid, 'SIGINT');
    await until(join(f.tmp, 'uninstalling'), run);
    process.kill(-child.pid, 'SIGINT');
    const { code, output } = await done;
    assert.equal(code, 130, output);
    assert.equal(readFileSync(join(f.shop, 'specs/user.md'), 'utf8'), 'mine');
    assert.ok(!existsSync(join(f.shop, 'custom/plugins/Stub')));
    assert.equal(readFileSync(join(f.tmp, 'calls'), 'utf8'), 'uninstalled\n', 'the restore ran once and its command finished');
    assert.equal(pids(f.tmp).length, 2);
    assert.deepEqual(pids(f.tmp).filter(alive), [], 'no stub process is left');
    const { dir, manifest } = evidenceOf(f.suite);
    assert.equal(manifest.interrupted.signal, 'SIGINT');
    assert.equal(manifest.stages.length, 1);
    assert.equal(manifest.stages[0].rounds[0].interrupted, true);
    const result = analyze(dir);
    assert.equal(result.exitCode, 2, JSON.stringify(result.checks.filter((c) => c.status === 'fail')));
    assert.equal(result.checks.find((c) => c.id === 'run.interrupted').status, 'unknown');
});

test('SIGTERM to collect alone restores too', { skip: windows, timeout: 60_000 }, async (t) => {
    const f = fake(t);
    const { child, done } = collect(f);
    await until(join(f.tmp, 'running'));
    child.kill('SIGTERM');
    const { code, output } = await done;
    assert.equal(code, 143, output);
    assert.equal(analyze(evidenceOf(f.suite).dir).exitCode, 2);
    assert.equal(readFileSync(join(f.shop, 'specs/user.md'), 'utf8'), 'mine');
    assert.deepEqual(pids(f.tmp).filter(alive), []);
});

test('with --keep an interrupted run is not restored', { skip: windows, timeout: 60_000 }, async (t) => {
    const f = fake(t);
    const { child, done } = collect(f, '--keep');
    await until(join(f.tmp, 'running'));
    process.kill(-child.pid, 'SIGINT');
    assert.equal((await done).code, 130);
    assert.equal(analyze(evidenceOf(f.suite).dir).exitCode, 2);
    assert.equal(readFileSync(join(f.shop, 'specs/user.md'), 'utf8'), 'edited by the agent');
    assert.deepEqual(pids(f.tmp).filter(alive), []);
});

test('Ctrl-C during a synchronous command starts no agent and restores', { skip: windows, timeout: 60_000 }, async (t) => {
    const f = fake(t);
    // Stage 4 alone installs its frozen input, a plugin, with synchronous composer and console calls.
    const { child, done } = collect(f, '--stage', '4');
    await until(join(f.tmp, 'running'));
    process.kill(-child.pid, 'SIGINT');
    const { code, output } = await done;
    assert.equal(code, 130, output);
    assert.deepEqual(pids(f.tmp), [], 'the agent never started');
    assert.equal(analyze(evidenceOf(f.suite).dir).exitCode, 2);
    assert.deepEqual(readdirSync(join(f.shop, 'custom/plugins')), []);
    assert.deepEqual(readdirSync(join(f.shop, 'specs')), ['user.md']);
});

test('Ctrl-C while the specs editor starts leaves it unknown, not broken', { skip: windows, timeout: 60_000 }, async (t) => {
    const f = fake(t);
    // A stand-in editor whose start command never returns.
    writeFileSync(join(f.tmp, 'cli.mjs'), "import { writeFileSync } from 'node:fs';\nif (process.argv.includes('start')) { writeFileSync(process.env.STUB_DIR + '/starting', ''); setTimeout(() => {}, 30_000); }\n");
    mkdirSync(join(f.shop, '.claude/skills/sw-specs-editor'), { recursive: true });
    writeFileSync(join(f.shop, '.claude/skills/sw-specs-editor/SKILL.md'), '---\nname: sw-specs-editor\n---\n\nnode ' + join(f.tmp, 'cli.mjs') + ' sw-specs-editor guide\n');
    f.env = { STUB_QUICK: '1' };
    const run = collect(f, '--stage', '1');
    await until(join(f.tmp, 'starting'), run);
    process.kill(-run.child.pid, 'SIGINT');
    const { code, output } = await run.done;
    assert.equal(code, 130, output);
    const { dir, manifest } = evidenceOf(f.suite);
    assert.equal(manifest.editor.collected, false);
    assert.equal(analyze(dir).specsEditor, 'unknown');
});
