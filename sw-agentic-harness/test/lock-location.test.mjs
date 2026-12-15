// Where the lock lands, and what makes it safe to commit.
//
// One lock per project at `.agents/sw-agentic-harness.lock`, committed with the
// installed skills, agents and host configuration. It holds no per-machine
// value, so two installs in different folders give the same bytes, a fresh
// clone (LF or CRLF) reports no drift, and the target agents travel with it.
// A `--scope user` install keeps the same file under $HOME.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ALL_AGENT_FLAGS, ALL_MARKERS, LOCK, cleanup, exists, hostRepo, mtimes, parse, readJson, readLock,
  readText, run, shopwareRepo,
} from './helpers.mjs';

/** Rewrite every file under `dir` with CRLF line endings, the way `core.autocrlf=true` checks a repository out. */
function toCrlf(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { toCrlf(path); continue; }
    const text = readFileSync(path, 'utf8');
    writeFileSync(path, text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
  }
}

test('the lock is .agents/sw-agentic-harness.lock, with or without var/', () => {
  for (const make of [hostRepo, shopwareRepo]) {
    const root = make({ dirs: ['.claude'] });
    try {
      const body = parse(run(['apply', '--yes', '--agent', 'claude-code', '--root', root]));
      assert.equal(body.ok, true);
      assert.equal(body.lock_file, LOCK);
      assert.ok(readLock(root).files['.claude/agents/sw-qa-engineer.md']);
      if (exists(root, 'var')) assert.deepEqual(readdirSync(join(root, 'var')), [], 'nothing under var/');
      assert.ok(!exists(root, '.gitignore') || !readText(root, '.gitignore').includes('.agents'), 'the lock is never gitignored');
    } finally { cleanup(root); }
  }
});

test('two installs in folders with different absolute paths give a byte-identical lock and MCP entries', () => {
  const roots = [hostRepo({ dirs: ALL_MARKERS }), hostRepo({ dirs: ALL_MARKERS })];
  try {
    assert.notEqual(roots[0], roots[1]);
    for (const root of roots) parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    assert.equal(readText(roots[0], LOCK), readText(roots[1], LOCK));
    for (const file of ['.mcp.json', '.vscode/mcp.json', '.cursor/mcp.json', '.codex/config.toml']) {
      assert.equal(readText(roots[0], file), readText(roots[1], file), file);
    }
  } finally { roots.forEach(cleanup); }
});

test('install creates .agents/ for the lock and uninstall removes it again; the lock goes with it', () => {
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    parse(run(['apply', '--yes', '--agent', 'claude-code', '--root', root]));
    assert.deepEqual(readdirSync(join(root, '.agents')), ['sw-agentic-harness.lock']);
    const body = parse(run(['uninstall', '--yes', '--root', root]));
    assert.equal(body.ok, true);
    assert.equal(exists(root, '.agents'), false);
  } finally { cleanup(root); }
});

test('uninstall keeps a .agents/ it did not create, and anything the user put in it', () => {
  const root = hostRepo({ files: { '.agents/notes.txt': 'mine\n' }, dirs: ['.claude'] });
  try {
    parse(run(['apply', '--yes', '--agent', 'claude-code', '--root', root]));
    assert.equal(readLock(root).created_dirs.includes('.agents'), false);
    parse(run(['uninstall', '--yes', '--root', root]));
    assert.equal(exists(root, LOCK), false);
    assert.equal(readText(root, '.agents/notes.txt'), 'mine\n');
  } finally { cleanup(root); }
});

test('a Codex install owns the .agents/ it created and removes it with the lock', () => {
  const root = hostRepo({ dirs: ['.codex'] });
  try {
    parse(run(['apply', '--yes', '--agent', 'codex', '--root', root]));
    assert.ok(exists(root, '.agents/skills/sw-setup/SKILL.md'));
    parse(run(['uninstall', '--yes', '--root', root]));
    assert.equal(exists(root, '.agents'), false);
    assert.ok(exists(root, '.codex'), 'a host folder is never removed');
  } finally { cleanup(root); }
});

test('the lock folder alone does not make Codex a detected agent', () => {
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    parse(run(['apply', '--yes', '--agent', 'claude-code', '--root', root]));
    const body = parse(run(['status', '--root', root]));
    assert.deepEqual(body.candidates, ['claude-code']);
  } finally { cleanup(root); }
});

test('uninstall --scope user removes a user-scope install: its file, its lock and the .agents folder', () => {
  const home = mkdtempSync(join(tmpdir(), 'sw-home-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  try {
    mkdirSync(join(home, '.claude', 'skills', 'sw-x'), { recursive: true });
    mkdirSync(join(home, '.agents'));
    writeFileSync(join(home, '.claude', 'skills', 'sw-x', 'SKILL.md'), 'x\n');
    writeFileSync(join(home, LOCK), JSON.stringify({
      schema: 1, content_version: 1, scope: 'user', version: '0.1.19', targets: ['claude-code'],
      agents: { 'claude-code': { version: '0.1.19' } },
      files: { '.claude/skills/sw-x/SKILL.md': { host: 'claude-code', hash: 'x', created_file: true } },
      created_dirs: ['.agents', '.claude/skills', '.claude/skills/sw-x'],
    }));
    const body = parse(run(['uninstall', '--yes', '--scope', 'user'], { env }));
    assert.equal(body.ok, true);
    assert.equal(exists(home, '.claude/skills/sw-x'), false);
    assert.equal(exists(home, '.agents'), false);
  } finally { cleanup(home); }
});

test('a fresh clone reports no drift and installs with the committed target agents, LF and CRLF', () => {
  const origin = hostRepo({ dirs: ['.claude', '.codex'] });
  const clones = [];
  try {
    parse(run(['apply', '--yes', '--agent', 'claude-code', '--agent', 'codex', '--root', origin]));
    for (const crlf of [false, true]) {
      const clone = mkdtempSync(join(tmpdir(), 'sw-clone-'));
      clones.push(clone);
      cpSync(origin, clone, { recursive: true });
      if (crlf) toCrlf(clone);

      const status = parse(run(['status', '--root', clone]));
      assert.equal(status.state, 'ok', `${crlf ? 'CRLF' : 'LF'} clone: ${JSON.stringify(status.drift)}`);
      assert.deepEqual(status.drift, []);
      assert.deepEqual(status.targets, { agents: ['claude-code', 'codex'], source: 'lock', lock_file: LOCK });

      const before = mtimes(clone);
      const body = parse(run(['install', '--root', clone]));
      assert.equal(body.ok, true);
      assert.deepEqual(body.agents.map((a) => a.id), ['claude-code', 'codex']);
      assert.equal(body.summary.created + body.summary.updated + body.summary.drift + body.summary.conflict, 0);
      assert.deepEqual(mtimes(clone), before, 'nothing is rewritten');
    }
  } finally { [origin, ...clones].forEach(cleanup); }
});

test('agents --agent changes the committed lock; a declined rule lands in it too', () => {
  const root = hostRepo({ dirs: ['.claude', '.codex'] });
  try {
    parse(run(['install', '--agent', 'claude-code', '--root', root]));
    assert.deepEqual(readLock(root).targets, ['claude-code']);
    parse(run(['agents', '--agent', 'claude-code', '--agent', 'codex', '--root', root]));
    assert.deepEqual(readLock(root).targets, ['claude-code', 'codex']);

    const doc = readJson(root, '.claude/settings.json');
    const dropped = doc.permissions.deny.shift();
    writeFileSync(join(root, '.claude', 'settings.json'), JSON.stringify(doc, null, 2));
    parse(run(['apply', '--yes', '--root', root]));
    assert.ok(readLock(root).declined.some((d) => d.value === dropped));
    assert.equal(JSON.parse(readText(root, LOCK)).declined[0].at, undefined);
  } finally { cleanup(root); }
});

test('apply stores the installed package version in the lock', () => {
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    parse(run(['apply', '--yes', '--agent', 'claude-code', '--root', root]));
    const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'));
    assert.equal(readLock(root).version, version);
  } finally { cleanup(root); }
});
