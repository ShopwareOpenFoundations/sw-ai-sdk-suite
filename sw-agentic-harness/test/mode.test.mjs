// The mode per host (installer or plugin), the plugin switch, the Claude Code
// switch in both directions, and `--scope user` gone from install/apply/plan.

import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  LOCK, cleanup, exists, hostRepo, parse, readJson, readLock, readText, run, shopwareRepo,
} from './helpers.mjs';

const SWITCH = 'sw@shopware-ai-coding-tools';
const PLUGIN_STEP = ['apply', '--yes', '--config-only', '--agent', 'claude-code'];
const SKILL = '.claude/skills/sw-setup/SKILL.md';
const HOOK = '.claude/hooks/sw-knowledge-routing.mjs';

const full = (root, extra = []) => parse(run(['apply', '--yes', '--agent', 'claude-code', ...extra, '--root', root]));
const step = (root, extra = []) => run([...PLUGIN_STEP, ...extra, '--root', root]);

test('a full Claude Code apply records the mode and writes the plugin switch; uninstall reverts it', () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { '.claude/settings.json': '{"theme":"dark"}\n' } });
  try {
    full(root);
    assert.deepEqual(readLock(root).agents['claude-code'], { version: readLock(root).version, mode: 'installer' });
    assert.equal(readJson(root, '.claude/settings.json').enabledPlugins[SWITCH], false);
    parse(run(['uninstall', '--yes', '--root', root]));
    assert.deepEqual(readJson(root, '.claude/settings.json'), { theme: 'dark' });
  } finally { cleanup(root); }
});

test('a lock whose host entry has no mode reads as installer', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    full(root);
    const lock = readLock(root);
    lock.agents['claude-code'] = { version: lock.version };
    writeFileSync(join(root, LOCK), JSON.stringify(lock));
    const status = parse(run(['status', '--root', root]));
    assert.equal(status.agents.find((a) => a.id === 'claude-code').mode, 'installer');
    assert.equal(step(root).code, 2, 'config-only needs --switch on an installer lock');
    assert.equal(full(root).ok, true);
    assert.equal(readLock(root).agents['claude-code'].mode, 'installer');
  } finally { cleanup(root); }
});

test('the project step on a fresh project writes config only, in plugin mode', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    const r = parse(step(root));
    assert.equal(r.ok, true);
    assert.equal(readLock(root).agents['claude-code'].mode, 'plugin');
    assert.equal(exists(root, '.mcp.json'), true);
    assert.equal(exists(root, '.claude/skills'), false);
    assert.equal(exists(root, '.claude/agents'), false);
    assert.equal(exists(root, HOOK), false);
    const settings = readJson(root, '.claude/settings.json');
    assert.ok(settings.permissions.deny.length);
    assert.equal(settings.hooks, undefined);
    assert.equal(settings.enabledPlugins, undefined);
    const status = parse(run(['status', '--root', root]));
    assert.equal(status.agents.find((a) => a.id === 'claude-code').mode, 'plugin');
    assert.deepEqual(status.hooks, []);
    assert.equal(parse(run(['plan', '--root', root])).summary.create, 0);
    assert.equal(parse(run(['apply', '--yes', '--root', root])).summary.created, 0, 'plain apply keeps the recorded mode');
    assert.equal(exists(root, '.claude/skills'), false);
  } finally { cleanup(root); }
});

test('--config-only is a usage error with another agent, with none resolved, and without --switch in installer mode', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.codex'] });
  try {
    assert.equal(run(['apply', '--yes', '--config-only', '--agent', 'codex', '--root', root]).code, 2);
    assert.equal(run(['apply', '--yes', '--config-only', '--agent', 'claude-code', '--agent', 'codex', '--root', root]).code, 2);
    full(root);
    const r = step(root);
    assert.equal(r.code, 2);
    assert.match(parse(r).error, /--switch/);
    assert.equal(exists(root, SKILL), true, 'nothing changed');
  } finally { cleanup(root); }
});

test('switch to plugin removes unedited files and the hook, keeps and reports the edited one', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    full(root);
    appendFileSync(join(root, SKILL), '\nmine\n');
    const body = parse(step(root, ['--switch']));
    assert.equal(body.ok, true);
    assert.equal(body.switched, 'plugin');
    assert.deepEqual(body.kept.map((k) => k.target), [SKILL]);
    assert.match(body.kept[0].reason, /edited/);
    assert.equal(exists(root, SKILL), true);
    assert.equal(exists(root, '.claude/skills/sw-design-solution/SKILL.md'), false);
    assert.equal(exists(root, '.claude/agents'), false);
    assert.equal(exists(root, HOOK), false);
    assert.equal(exists(root, '.claude/hooks'), false);
    const settings = readJson(root, '.claude/settings.json');
    assert.equal(settings.hooks, undefined);
    assert.equal(settings.enabledPlugins, undefined);
    const lock = readLock(root);
    assert.equal(lock.agents['claude-code'].mode, 'plugin');
    assert.ok(lock.files[SKILL], 'the kept file stays in the lock');
    assert.equal(lock.files[HOOK], undefined);
    parse(run(['uninstall', '--yes', '--root', root]));
    assert.equal(exists(root, SKILL), false, 'uninstall still removes the kept file');
  } finally { cleanup(root); }
});

test('switch back is a full apply: content, hook, plugin switch and mode return', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    parse(step(root));
    const refused = parse(run(['apply', '--yes', '--switch', '--agent', 'claude-code', '--root', root]));
    assert.equal(refused.switched, 'installer');
    assert.equal(exists(root, SKILL), true);
    assert.equal(exists(root, HOOK), true);
    assert.equal(readJson(root, '.claude/settings.json').enabledPlugins[SWITCH], false);
    assert.equal(readLock(root).agents['claude-code'].mode, 'installer');
  } finally { cleanup(root); }
});

test('Cursor gets its own copies while Claude Code is in plugin mode and loses them on switch back', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.cursor'] });
  try {
    parse(run(['apply', '--yes', '--agent', 'claude-code', '--agent', 'cursor', '--root', root]));
    assert.equal(exists(root, '.cursor/skills'), false, 'installer mode: Cursor reads .claude/');
    parse(step(root, ['--switch']));
    assert.equal(exists(root, '.cursor/skills/sw-setup/SKILL.md'), true);
    assert.equal(exists(root, '.cursor/agents'), true);
    assert.equal(exists(root, '.claude/skills'), false);
    assert.equal(readLock(root).agents.cursor.mode, 'installer');
    parse(run(['apply', '--yes', '--switch', '--agent', 'claude-code', '--root', root]));
    assert.equal(exists(root, '.cursor/skills'), false);
    assert.equal(exists(root, '.cursor/agents'), false);
    assert.equal(exists(root, SKILL), true);
  } finally { cleanup(root); }
});

test("another host's apply works in a plugin-mode project", () => {
  const root = shopwareRepo({ dirs: ['.claude', '.codex'] });
  try {
    parse(step(root));
    const body = parse(run(['apply', '--yes', '--agent', 'codex', '--root', root]));
    assert.equal(body.ok, true);
    assert.equal(exists(root, '.agents/skills/sw-setup/SKILL.md'), true);
    assert.equal(exists(root, '.claude/skills'), false);
    const lock = readLock(root);
    assert.equal(lock.agents.codex.mode, 'installer');
    assert.equal(lock.agents['claude-code'].mode, 'plugin');
    const both = parse(run(['apply', '--yes', '--agent', 'claude-code', '--agent', 'codex', '--root', root]));
    assert.equal(both.summary.created, 0);
    assert.equal(exists(root, '.claude/skills'), false, 'one run: Claude Code config only, Codex full');
  } finally { cleanup(root); }
});

test('--scope user on install, apply and plan exits 2 and names the plugin; uninstall and status keep it', () => {
  const home = mkdtempSync(join(tmpdir(), 'sw-home-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  try {
    mkdirSync(join(home, '.claude'));
    for (const cmd of ['install', 'apply', 'plan']) {
      const r = run([cmd, '--yes', '--scope', 'user', '--agent', 'claude-code'], { env });
      assert.equal(r.code, 2, cmd);
      assert.match(parse(r).error, /sw@shopware-ai-coding-tools/);
      assert.match(parse(r).error, /Codex, Copilot and Cursor install per project/);
    }
    assert.equal(exists(home, '.agents'), false);
    assert.equal(run(['uninstall', '--yes', '--scope', 'user'], { env }).code, 0);
    assert.equal(run(['status', '--scope', 'user'], { env }).code, 0);
  } finally { cleanup(home); }
});

test('status reports user_scope_install from a lock under $HOME, project scope only', () => {
  const home = mkdtempSync(join(tmpdir(), 'sw-home-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    assert.equal(parse(run(['status', '--root', root], { env })).user_scope_install, null);
    mkdirSync(join(home, '.agents'));
    writeFileSync(join(home, LOCK), JSON.stringify({ content_version: 1, version: '0.1.19' }));
    assert.deepEqual(parse(run(['status', '--root', root], { env })).user_scope_install,
      { lock: '~/.agents/sw-agentic-harness.lock', version: '0.1.19' });
    assert.equal(readText(home, LOCK).includes('0.1.19'), true);
  } finally { cleanup(root); cleanup(home); }
});

test('plain apply, plan and status in plugin mode carry the plugin-mode warning, human output too', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    parse(step(root));
    const text = 'Claude Code is in plugin mode: config only. To switch back: apply --yes --switch --agent claude-code.';
    for (const cmd of [['apply', '--yes'], ['plan'], ['status']]) {
      const body = parse(run([...cmd, '--root', root]));
      assert.ok(body.warnings.includes(text), cmd.join(' '));
    }
    assert.ok(run(['status', '--root', root], { json: false }).stdout.includes(text));
    assert.equal(parse(step(root)).warnings.includes(text), false, 'the project step itself says nothing');
  } finally { cleanup(root); }
});

test('apply --agent cursor alone plans its own copies in plugin mode, even with a kept .claude/skills file', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.cursor'] });
  try {
    full(root);
    appendFileSync(join(root, SKILL), '\nmine\n');
    parse(step(root, ['--switch']));
    assert.equal(exists(root, SKILL), true);
    const body = parse(run(['apply', '--yes', '--agent', 'cursor', '--root', root]));
    assert.equal(body.ok, true);
    assert.equal(exists(root, '.cursor/skills/sw-setup/SKILL.md'), true);
    assert.equal(exists(root, '.cursor/agents'), true);
  } finally { cleanup(root); }
});

test('status.user_scope_install never fails on an unreadable user lock', () => {
  const home = mkdtempSync(join(tmpdir(), 'sw-home-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    mkdirSync(join(home, '.agents'));
    writeFileSync(join(home, LOCK), 'not json');
    const r = run(['status', '--root', root], { env });
    assert.equal(r.code, 0);
    assert.deepEqual(parse(r).user_scope_install, { lock: '~/.agents/sw-agentic-harness.lock', version: null });
  } finally { cleanup(root); cleanup(home); }
});

test('status survives an unreadable user lock (EACCES)', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const home = mkdtempSync(join(tmpdir(), 'sw-home-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    mkdirSync(join(home, '.agents'));
    writeFileSync(join(home, LOCK), '{}');
    chmodSync(join(home, LOCK), 0o000);
    const r = run(['status', '--root', root], { env });
    assert.equal(r.code, 0);
    assert.deepEqual(parse(r).user_scope_install, { lock: '~/.agents/sw-agentic-harness.lock', version: null });
  } finally { chmodSync(join(home, LOCK), 0o600); cleanup(root); cleanup(home); }
});

test('uninstall after switching to plugin and back leaves no .claude/settings.json', () => {
  const root = shopwareRepo();
  try {
    full(root);
    parse(step(root, ['--switch']));
    parse(run(['apply', '--yes', '--switch', '--agent', 'claude-code', '--root', root]));
    parse(run(['uninstall', '--yes', '--root', root]));
    assert.equal(exists(root, '.claude/settings.json'), false);
  } finally { cleanup(root); }
});

test('a project locked on the old plugin id keeps its old key, gets the new one, and uninstall removes what is left', () => {
  const OLD = 'sw@shopwareopenfoundations-sw-ecosystem';
  const SETTINGS = '.claude/settings.json';
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    full(root);
    const lock = readLock(root);
    for (const e of lock.json_pointers) {
      if (e.file === SETTINGS && e.pointer === `/enabledPlugins/${SWITCH}`) e.pointer = `/enabledPlugins/${OLD}`;
    }
    writeFileSync(join(root, LOCK), JSON.stringify(lock));
    const settings = readJson(root, SETTINGS);
    settings.enabledPlugins = { [OLD]: false };
    writeFileSync(join(root, SETTINGS), JSON.stringify(settings));

    const first = full(root);
    assert.equal(first.ok, true);
    assert.deepEqual(readJson(root, SETTINGS).enabledPlugins, { [OLD]: false, [SWITCH]: false });

    const again = readJson(root, SETTINGS);
    delete again.enabledPlugins[OLD];
    writeFileSync(join(root, SETTINGS), JSON.stringify(again));
    assert.equal(full(root).ok, true);
    assert.deepEqual(readJson(root, SETTINGS).enabledPlugins, { [SWITCH]: false });

    const gone = run(['uninstall', '--yes', '--root', root]);
    assert.equal(gone.code, 0);
    assert.deepEqual(parse(gone).missing.map((m) => m.target), [SETTINGS]);
    assert.equal(readJson(root, SETTINGS).enabledPlugins?.[SWITCH], undefined);
  } finally { cleanup(root); }
});
