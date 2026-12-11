// Target agents: `agents` writes them into the committed lock (`targets`), and
// every later command reads them from there instead of guessing from marker
// directories. Detection only ever yields `candidates`.

import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import {
  LOCK, cleanup, exists, hostRepo, parse, readLock, run, shopwareRepo, snapshot,
} from './helpers.mjs';

test('agents --agent saves the targets in the lock and writes nothing else', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    const body = parse(run(['agents', '--agent', 'claude-code', '--root', root]));
    assert.equal(body.ok, true);
    assert.deepEqual(body.targets, { agents: ['claude-code'], source: 'lock', lock_file: LOCK });
    assert.deepEqual(body.candidates, ['claude-code']);
    const lock = readLock(root);
    assert.deepEqual(lock.targets, ['claude-code']);
    assert.equal(lock.version, null, 'nothing is installed yet');
    assert.deepEqual(Object.keys(snapshot(root)).filter((p) => !p.startsWith('var/')), [LOCK]);
  } finally { cleanup(root); }
});

test('agents --agent works in a root without var/', () => {
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    const body = parse(run(['agents', '--agent', 'codex', '--root', root]));
    assert.equal(body.targets.lock_file, LOCK);
    assert.deepEqual(readLock(root).targets, ['codex']);
  } finally { cleanup(root); }
});

test('agents --json reads the targets back with the candidates', () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { '.vscode/mcp.json': '{}\n' } });
  try {
    const before = parse(run(['agents', '--root', root]));
    assert.equal(before.targets.source, 'none');
    assert.deepEqual(before.targets.agents, []);
    assert.deepEqual(before.candidates, ['claude-code', 'copilot']);
    assert.equal(exists(root, LOCK), false, 'reading must not write');

    run(['agents', '--agent', 'claude-code', '--root', root]);
    const after = parse(run(['agents', '--root', root]));
    assert.deepEqual(after.targets.agents, ['claude-code']);
    assert.deepEqual(after.candidates, ['claude-code', 'copilot']);
  } finally { cleanup(root); }
});

test('agents with an unknown id exits 2 and writes nothing', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    const before = snapshot(root);
    const r = run(['agents', '--agent', 'vim', '--root', root]);
    assert.equal(r.code, 2);
    assert.deepEqual(snapshot(root), before);
  } finally { cleanup(root); }
});

test('apply --yes with target agents in the lock and no TTY installs only those agents', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.vscode'] });
  try {
    run(['agents', '--agent', 'claude-code', '--root', root]);
    const r = run(['apply', '--yes', '--root', root]);
    assert.equal(r.code, 0);
    assert.deepEqual(parse(r).agents.map((a) => a.id), ['claude-code']);
    assert.ok(exists(root, '.claude/skills/sw-setup/SKILL.md'));
    assert.equal(exists(root, '.github'), false);
    assert.equal(exists(root, '.vscode/mcp.json'), false);
  } finally { cleanup(root); }
});

test('--agent overrides the target agents and leaves them as they were', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.codex'] });
  try {
    run(['agents', '--agent', 'claude-code', '--root', root]);
    const body = parse(run(['apply', '--yes', '--agent', 'codex', '--root', root]));
    assert.deepEqual(body.agents.map((a) => a.id), ['codex']);
    assert.deepEqual(readLock(root).targets, ['claude-code']);
  } finally { cleanup(root); }
});

test('the first install with --agent saves that choice as the targets', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    run(['install', '--agent', 'claude-code', '--root', root]);
    assert.deepEqual(readLock(root).targets, ['claude-code']);
  } finally { cleanup(root); }
});

test('the TTY picker saves its choice as the targets', async () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const realStdin = Object.getOwnPropertyDescriptor(process, 'stdin');
  const realOut = process.stdout.write;
  const realErr = process.stderr.write;
  try {
    const input = new PassThrough();
    input.isTTY = true;
    input.write('2\n');
    Object.defineProperty(process, 'stdin', { value: input, configurable: true });
    process.stdout.write = () => true;
    process.stderr.write = () => true;
    const { install } = await import('../lib/commands.mjs');
    await install(['--root', root, '--json']);
  } finally {
    process.stdout.write = realOut;
    process.stderr.write = realErr;
    Object.defineProperty(process, 'stdin', realStdin);
    process.exitCode = 0;
  }
  try {
    assert.deepEqual(readLock(root).targets, ['codex']);
  } finally { cleanup(root); }
});

test('uninstall removes the lock with its targets; --agent exits 2 and leaves it', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.codex'] });
  try {
    run(['agents', '--agent', 'claude-code', '--agent', 'codex', '--root', root]);
    run(['apply', '--yes', '--root', root]);
    assert.equal(run(['uninstall', '--yes', '--agent', 'codex', '--root', root]).code, 2);
    assert.deepEqual(readLock(root).targets, ['claude-code', 'codex']);
    run(['uninstall', '--yes', '--root', root]);
    assert.equal(exists(root, LOCK), false);
  } finally { cleanup(root); }
});

test('status: a stray detected agent is not-targeted and does not count', () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { '.vscode/mcp.json': '{}\n' } });
  try {
    run(['agents', '--agent', 'claude-code', '--root', root]);
    run(['apply', '--yes', '--root', root]);
    const body = parse(run(['status', '--root', root]));
    const byId = Object.fromEntries(body.agents.map((a) => [a.id, a]));
    assert.equal(byId.copilot.state, 'not-targeted');
    assert.equal(byId.copilot.targeted, false);
    assert.equal(byId['claude-code'].targeted, true);
    assert.equal(byId['claude-code'].state, 'ok');
    assert.equal(body.state, 'ok');
    assert.deepEqual(body.drift, []);
    assert.deepEqual(body.targets, { agents: ['claude-code'], source: 'lock', lock_file: LOCK });
    assert.equal(body.lock_file, LOCK);
    assert.ok(body.candidates.includes('copilot'));
  } finally { cleanup(root); }
});

test('status with no target agents says so and names the verb', () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { '.vscode/mcp.json': '{}\n' } });
  try {
    const body = parse(run(['status', '--root', root]));
    assert.equal(body.targets.source, 'none');
    assert.equal(body.targets.lock_file, LOCK);
    assert.match(body.next_step, /agents --agent/);
    assert.ok(body.agents.every((a) => a.targeted === true));
  } finally { cleanup(root); }
});
