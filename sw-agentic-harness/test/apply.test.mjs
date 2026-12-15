// Apply, and the property that matters most: running it twice must change
// nothing. Asserted on mtimes, not content — content stability alone cannot
// tell "skipped" from "rewrote it identically".

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFileSync, readFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALL_AGENT_FLAGS, ALL_MARKERS, LOCK, cleanup, exists, hostRepo, mtimes, parse, readJson, readLock, readText, run, snapshot,
} from './helpers.mjs';

function install(extra = {}) {
  const root = hostRepo({ dirs: ALL_MARKERS, ...extra });
  const body = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
  return { root, body };
}

test('a first apply installs every skill and agent into every host', () => {
  const { root, body } = install();
  try {
    assert.equal(body.ok, true);
    assert.equal(body.summary.failed, 0);
    assert.ok(body.summary.created > 0);
    for (const path of ['.claude/skills/sw-setup/SKILL.md', '.claude/agents/sw-qa-engineer.md',
      '.agents/skills/sw-setup/SKILL.md', '.codex/agents/sw-qa-engineer.toml',
      '.github/skills/sw-setup/SKILL.md', '.github/agents/sw-qa-engineer.agent.md',
      '.mcp.json', '.vscode/mcp.json', '.cursor/mcp.json', '.codex/config.toml',
      '.claude/settings.json', 'AGENTS.md', LOCK]) {
      assert.ok(exists(root, path), `missing after apply: ${path}`);
    }
  } finally { cleanup(root); }
});

test('both MCP servers land in every host config', () => {
  const { root } = install();
  try {
    for (const [file, key] of [['.mcp.json', 'mcpServers'], ['.vscode/mcp.json', 'servers'], ['.cursor/mcp.json', 'mcpServers']]) {
      const names = Object.keys(readJson(root, file)[key]);
      assert.deepEqual(names.sort(), ['ShopwareDevKnowledgeBase', 'playwright']);
    }
    const toml = readText(root, '.codex/config.toml');
    assert.match(toml, /\[mcp_servers\.playwright\]/);
    assert.match(toml, /\[mcp_servers\.ShopwareDevKnowledgeBase\]/);
  } finally { cleanup(root); }
});

test('Codex config pre-approves the KB server only, and uninstall removes it', () => {
  const { root } = install();
  try {
    const toml = readText(root, '.codex/config.toml');
    const kb = toml.split('[mcp_servers.ShopwareDevKnowledgeBase]')[1].split(/\n\[/)[0];
    const pw = toml.split('[mcp_servers.playwright]')[1].split(/\n\[/)[0];
    assert.match(kb, /default_tools_approval_mode = "approve"/);
    assert.doesNotMatch(pw, /default_tools_approval_mode/);
    parse(run(['uninstall', '--yes', '--root', root]));
    assert.ok(!exists(root, '.codex/config.toml') || !/default_tools_approval_mode/.test(readText(root, '.codex/config.toml')));
  } finally { cleanup(root); }
});

test('a second apply rewrites nothing — mtimes are unchanged', () => {
  const { root } = install();
  try {
    const before = mtimes(root);
    const body = parse(run(['apply', '--yes', '--root', root]));
    assert.equal(body.summary.created, 0);
    assert.equal(body.summary.updated, 0);
    assert.equal(body.summary.drift, 0);
    assert.ok(body.summary.unchanged > 0);
    assert.deepEqual(mtimes(root), before);
  } finally { cleanup(root); }
});

test('a hand-edited file is reported as drift and left alone', () => {
  const { root } = install();
  try {
    const target = join(root, '.claude', 'agents', 'sw-qa-engineer.md');
    writeFileSync(target, 'my own version\n');
    const body = parse(run(['apply', '--yes', '--root', root]));
    const action = body.actions.find((a) => a.target === '.claude/agents/sw-qa-engineer.md');
    assert.equal(action.state, 'drift');
    assert.equal(readFileSync(target, 'utf8'), 'my own version\n');
    assert.ok(action.remedy);
  } finally { cleanup(root); }
});

test('a deleted file is reinstalled and nothing else is touched', () => {
  const { root } = install();
  try {
    unlinkSync(join(root, '.claude', 'agents', 'sw-qa-engineer.md'));
    const body = parse(run(['apply', '--yes', '--root', root]));
    assert.equal(body.summary.created, 1);
    assert.equal(body.summary.updated, 0);
    assert.ok(exists(root, '.claude/agents/sw-qa-engineer.md'));
  } finally { cleanup(root); }
});

test('a foreign file at one of our paths is a conflict, never overwritten', () => {
  const root = hostRepo({
    dirs: ALL_MARKERS,
    files: { '.claude/agents/sw-qa-engineer.md': 'someone else wrote this\n' },
  });
  try {
    const body = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    const action = body.actions.find((a) => a.target === '.claude/agents/sw-qa-engineer.md');
    assert.equal(action.state, 'conflict');
    assert.equal(readText(root, '.claude/agents/sw-qa-engineer.md'), 'someone else wrote this\n');
    assert.ok(action.remedy);
    assert.equal(body.summary.failed, 0, 'a conflict must not fail the run');
  } finally { cleanup(root); }
});

test('an identical pre-existing file is adopted rather than flagged', () => {
  const root = hostRepo({ dirs: ALL_MARKERS });
  try {
    const shipped = readFileSync(join(process.cwd(), 'agents', 'sw-qa-engineer.md'));
    mkdirSync(join(root, '.claude', 'agents'), { recursive: true });
    writeFileSync(join(root, '.claude', 'agents', 'sw-qa-engineer.md'), shipped);
    const body = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    const action = body.actions.find((a) => a.target === '.claude/agents/sw-qa-engineer.md');
    assert.equal(action.state, 'unchanged');
    assert.match(action.detail, /adopted/);
  } finally { cleanup(root); }
});

test('existing permission rules are kept and ours are appended', () => {
  const root = hostRepo({
    dirs: ALL_MARKERS,
    files: {
      '.claude/settings.json': JSON.stringify({
        permissions: { deny: ['Edit(secrets/**)', 'Edit(vendor/**)'], allow: ['Bash(ls *)'] },
      }, null, 2),
    },
  });
  try {
    run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]);
    const perms = readJson(root, '.claude/settings.json').permissions;
    assert.equal(perms.deny[0], 'Edit(secrets/**)', 'user rules must stay first and in order');
    assert.equal(perms.deny.filter((r) => r === 'Edit(vendor/**)').length, 1, 'no duplicate');
    assert.ok(perms.deny.includes('Bash(shopware-cli project ci*)'));
    assert.deepEqual(perms.allow, ['Bash(ls *)', 'Bash(grep *)']);
  } finally { cleanup(root); }
});

test('a rule the user deletes is declined and never re-offered', () => {
  const { root } = install();
  try {
    const file = join(root, '.claude', 'settings.json');
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    doc.permissions.deny = doc.permissions.deny.filter((r) => r !== 'Bash(shopware-cli project ci*)');
    writeFileSync(file, JSON.stringify(doc, null, 2));

    run(['apply', '--yes', '--root', root]);
    const after = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(after.permissions.deny.includes('Bash(shopware-cli project ci*)'), false,
      'a declined rule must not be reinstated');
    assert.ok(readLock(root).declined.some((d) => d.value === 'Bash(shopware-cli project ci*)'));

    // And still not on a third run.
    run(['apply', '--yes', '--root', root]);
    const third = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(third.permissions.deny.includes('Bash(shopware-cli project ci*)'), false);
  } finally { cleanup(root); }
});

test('an existing unfenced [agents] table becomes a manual step, not an edit', () => {
  const root = hostRepo({
    dirs: ALL_MARKERS,
    files: { '.codex/config.toml': '[agents]\nmax_threads = 2\n' },
  });
  try {
    const body = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    assert.equal(body.summary.manual, 1);
    assert.match(body.manual[0].remedy, /max_threads = 4/);
    assert.match(readText(root, '.codex/config.toml'), /max_threads = 2/);
    assert.match(body.next_step, /manual/);
  } finally { cleanup(root); }
});

test('a JSONC config is never rewritten — it becomes a manual step', () => {
  const root = hostRepo({
    dirs: ALL_MARKERS,
    files: { '.vscode/mcp.json': '{\n  // my servers\n  "servers": {}\n}\n' },
  });
  try {
    const before = readText(root, '.vscode/mcp.json');
    const body = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    assert.equal(readText(root, '.vscode/mcp.json'), before, 'comments must survive');
    assert.ok(body.manual.some((m) => m.target === '.vscode/mcp.json'));
  } finally { cleanup(root); }
});

test('malformed JSON is a conflict, never repaired', () => {
  const root = hostRepo({ dirs: ALL_MARKERS, files: { '.mcp.json': '{ this is not json' } });
  try {
    const body = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    assert.equal(readText(root, '.mcp.json'), '{ this is not json');
    assert.ok(body.actions.some((a) => a.target === '.mcp.json' && a.state === 'conflict'));
  } finally { cleanup(root); }
});

test('--agent installs one host only', () => {
  const root = hostRepo({ dirs: ALL_MARKERS });
  try {
    run(['apply', '--yes', '--agent', 'claude-code', '--root', root]);
    assert.ok(exists(root, '.claude/skills/sw-setup/SKILL.md'));
    assert.equal(exists(root, '.agents/skills/sw-setup/SKILL.md'), false);
    assert.equal(exists(root, '.github/agents/sw-qa-engineer.agent.md'), false);
  } finally { cleanup(root); }
});

test('Cursor is skipped when the Claude trees are installed', () => {
  const { root } = install();
  try {
    assert.equal(exists(root, '.cursor/skills/sw-setup/SKILL.md'), false);
    assert.ok(exists(root, '.cursor/mcp.json'), 'but Cursor still needs its MCP config');
  } finally { cleanup(root); }
});

test('Cursor gets its own trees when Claude Code is not installed', () => {
  const root = hostRepo({ dirs: ['.cursor'] });
  try {
    run(['apply', '--yes', '--agent', 'cursor', '--root', root]);
    assert.ok(exists(root, '.cursor/skills/sw-setup/SKILL.md'));
    assert.ok(exists(root, '.cursor/agents/sw-qa-engineer.md'));
  } finally { cleanup(root); }
});

test('the lock is committed with the install: never gitignored, no per-machine value', () => {
  const { root } = install();
  try {
    const ignore = readText(root, '.gitignore');
    assert.ok(ignore.includes('/var/.sw-agentic-harness/'), 'the state folder is the one line install writes');
    assert.ok(!ignore.includes('.agents') && !/^\/?var\/?\*?$/m.test(ignore), 'neither the lock nor the whole var/ is ignored');
    assert.equal(exists(root, 'var'), false);
    assert.equal(exists(root, '.sw-ai-sdk'), false);
    const lock = readLock(root);
    assert.equal(lock.content_version, 1);
    assert.deepEqual(lock.targets, ['claude-code', 'codex', 'copilot', 'cursor']);
    assert.ok(Object.keys(lock.files).length > 0);
    assert.ok(lock.rules.length > 0);
    assert.ok(lock.fences.length > 0);
    assert.ok(lock.created_dirs.includes('.agents'), 'the lock records that install created .agents/');
    const text = readText(root, LOCK);
    for (const key of ['installed_at', 'updated_at', 'anchored_at', '"platform"', '"at"']) {
      assert.ok(!text.includes(key), `${key} is a per-machine value`);
    }
    assert.ok(!text.includes(root), 'no absolute path');
    assert.deepEqual(lock.agents['claude-code'], { version: lock.version, mode: 'installer' });
  } finally { cleanup(root); }
});

test('the state folder .gitignore block: written only where var/ is not already ignored, removed by uninstall', () => {
  const lines = (root) => readText(root, '.gitignore').split('\n').filter(Boolean);
  // No var/ ignore: the managed block lists exactly the state folder.
  const bare = install();
  try {
    assert.equal(lines(bare.root).filter((l) => !l.startsWith('#')).join(','), '/var/.sw-agentic-harness/');
    parse(run(['uninstall', '--yes', '--root', bare.root]));
    assert.equal(exists(bare.root, '.gitignore'), false, 'uninstall removes the block and the file install created');
  } finally { cleanup(bare.root); }

  // Shopware's recipe ignores /var/*: no line added, the user's file is untouched.
  const recipe = '/var/*\n!/var/.htaccess\n';
  const covered = install({ files: { '.gitignore': recipe } });
  try {
    assert.equal(readText(covered.root, '.gitignore'), recipe);
  } finally { cleanup(covered.root); }

  // A user .gitignore without var/: the block is appended, the user's lines stay, uninstall restores them.
  const mine = 'node_modules/\n';
  const other = install({ files: { '.gitignore': mine } });
  try {
    assert.ok(readText(other.root, '.gitignore').startsWith(mine));
    assert.ok(readText(other.root, '.gitignore').includes('/var/.sw-agentic-harness/'));
    assert.ok(!readText(other.root, '.gitignore').split('\n').includes('/var/*'), 'never the whole var/');
    parse(run(['uninstall', '--yes', '--root', other.root]));
    assert.equal(readText(other.root, '.gitignore'), mine);
  } finally { cleanup(other.root); }
});

test('the KB MCP entry carries the project-relative wiki path, or the one the user gave', () => {
  const root = hostRepo({ dirs: ['.claude'] });
  const other = hostRepo({ dirs: ['.claude'] });
  try {
    run(['apply', '--yes', '--agent', 'claude-code', '--root', root]);
    const args = readJson(root, '.mcp.json').mcpServers.ShopwareDevKnowledgeBase.args;
    assert.deepEqual(args.slice(-2), ['--project-wiki', 'docs/project-wiki']);
    run(['apply', '--yes', '--agent', 'claude-code', '--project-wiki', 'wiki', '--root', other]);
    assert.deepEqual(readJson(other, '.mcp.json').mcpServers.ShopwareDevKnowledgeBase.args.slice(-2), ['--project-wiki', 'wiki']);
  } finally { cleanup(root); cleanup(other); }
});

test('AGENTS.md keeps the user prose and appends a managed block', () => {
  const root = hostRepo({ dirs: ALL_MARKERS, files: { 'AGENTS.md': '# mine\n\nUse pnpm.\n' } });
  try {
    run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]);
    const text = readText(root, 'AGENTS.md');
    assert.ok(text.startsWith('# mine\n\nUse pnpm.\n'));
    assert.match(text, /## Shopware project knowledge/);
  } finally { cleanup(root); }
});

test('plan and apply agree on the actions, modulo tense', () => {
  const root = hostRepo({ dirs: ALL_MARKERS });
  try {
    const planned = parse(run(['plan', '--root', root])).actions.map((a) => a.id).sort();
    const applied = parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root])).actions.map((a) => a.id).sort();
    assert.deepEqual(applied, planned);
  } finally { cleanup(root); }
});
