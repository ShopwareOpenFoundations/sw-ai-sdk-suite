// What `uninstall` removes by the lock and by fixed path, what it keeps and why.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GITIGNORE_LINES } from '../lib/left-in-place.mjs';
import {
  ALL_AGENT_FLAGS, PKG_ROOT, cleanup, exists, hostRepo, keptFiles, parse, readLock, run, shopwareRepo, snapshot,
} from './helpers.mjs';

function install(root, flags) {
  assert.equal(run(['install', ...flags, '--root', root]).code, 0);
}

function uninstall(root) {
  return parse(run(['uninstall', '--yes', '--root', root]));
}

function put(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(root, ...path.split('/')), text);
  }
}

const EDITORS = ['sw-specs-editor', 'sw-tender-discovery-tool'];
const editorSkills = (dirs) => dirs.flatMap((d) => EDITORS.map((e) => `${d}/${e}/SKILL.md`));
const PROJECT_DIRS = ['.claude/skills', '.agents/skills', '.codex/skills'];
const STATE_FILES = [
  'specs/.editor/s1/session.json',
  'specs/.rfp/t1/extraction.json',
  'var/verification-screenshots/fail.png',
  'var/sw-ai-sdk/tender/partner-profile.md',
];
const EDITOR_DIRS = PROJECT_DIRS.flatMap((d) => EDITORS.map((e) => `${d}/${e}`));
const PURGED_DIRS = [
  'specs/.editor', 'specs/.rfp', 'var/verification-screenshots', 'var/sw-ai-sdk/tender',
];
const KEPT_FILES = {
  'custom/plugins/Foo/phpunit.xml.dist': '<phpunit/>\n',
  'custom/plugins/Foo/tests/TestBootstrap.php': '<?php\n',
  'custom/plugins/Foo/jest.config.js': 'module.exports = {};\n',
  'tests/acceptance/package.json': '{}\n',
  'tests/acceptance/.env': 'TOKEN=1\n',
  'tests/acceptance/test-results/r.json': '{}\n',
  'docs/project-wiki/index.md': 'wiki\n',
  'specs/0001-x.md': 'prd\n',
  'specs/rfp-0001-x-analysis.md': 'analysis\n',
  '.gitignore': `${GITIGNORE_LINES.join('\n')}\n`,
  'var/cache/x': 'cache\n',
};

function plant(root, editors = editorSkills(PROJECT_DIRS), state = STATE_FILES) {
  put(root, Object.fromEntries([...editors, ...state].map((p) => [p, 'mine\n'])));
}



const SYMLINKS = process.platform === 'win32' ? { skip: 'symlinks need privileges on Windows' } : {};
const POSIX_ONLY = process.platform === 'win32' ? { skip: 'lstat below a file reports ENOENT, not ENOTDIR, on Windows' } : {};
const SKILL = '.claude/skills/sw-setup/SKILL.md';

test('a full uninstall removes the editor note, the anchor and var/sw-ai-sdk', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    writeFileSync(join(root, 'var', 'sw-ai-sdk', 'sw-setup-editors.json'), '{"sw-specs-editor":"declined"}\n');
    uninstall(root);
    assert.equal(exists(root, 'var/sw-ai-sdk'), false);
    assert.equal(exists(root, 'var'), true);
  } finally { cleanup(root); }
});

test('uninstall purges editor skills and tool state, and never touches project work', () => {
  const root = shopwareRepo({ dirs: ['.claude', '.codex'] });
  try {
    install(root, ALL_AGENT_FLAGS);
    plant(root);
    put(root, KEPT_FILES);
    const before = snapshot(root);
    const body = uninstall(root);
    const after = snapshot(root);
    const all = [...EDITOR_DIRS, ...PURGED_DIRS];
    assert.deepEqual([...body.purged].sort(), [...all].sort());
    assert.equal(body.summary.purged, all.length);
    for (const dir of all) assert.equal(exists(root, dir), false, dir);
    for (const path of Object.keys(KEPT_FILES)) assert.equal(after[path], before[path], path);
    assert.equal(exists(root, 'var'), true);
    assert.equal(exists(root, 'var/sw-ai-sdk'), false);
    assert.deepEqual(body.left_in_place.map((i) => i.kind), ['gitignore', 'acceptance-tests', 'project-wiki']);
    assert.deepEqual(body.left_in_place[0].lines, GITIGNORE_LINES);
    assert.match(body.next_step, /3 item\(s\) stay — see `left_in_place`/);
  } finally { cleanup(root); }
});

test('the human output lists what was also removed and what stays', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    plant(root, [], ['specs/.editor/s1/session.json']);
    put(root, { 'docs/project-wiki/index.md': 'wiki\n' });
    const text = run(['uninstall', '--yes', '--root', root], { json: false }).stdout;
    assert.match(text, /Also removed\n\s+specs\/\.editor/);
    assert.match(text, /Left in place — your project uses these; keep them/);
  } finally { cleanup(root); }
});

test('next_step points at left_in_place only when something stays', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    put(root, { 'docs/project-wiki/index.md': 'wiki\n' });
    assert.match(uninstall(root).next_step, /1 item\(s\) stay — see `left_in_place`\./);
  } finally { cleanup(root); }
  const bare = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(bare, ['--agent', 'claude-code']);
    assert.doesNotMatch(uninstall(bare).next_step, /stay/);
  } finally { cleanup(bare); }
});

test('--scope user purges only the editor skills under the user skills dirs', () => {
  const home = shopwareRepo({ dirs: ['.claude'] });
  try {
    plant(home);
    put(home, KEPT_FILES);
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    assert.equal(run(['install', '--agent', 'claude-code', '--scope', 'user'], { env }).code, 0);
    const body = parse(run(['uninstall', '--yes', '--scope', 'user'], { env }));
    assert.deepEqual([...body.purged].sort(), [...EDITOR_DIRS].sort());
    for (const path of editorSkills(PROJECT_DIRS)) assert.equal(exists(home, path), false, path);
    for (const path of STATE_FILES) assert.equal(exists(home, path), true, path);
    assert.deepEqual(body.left_in_place, []);
  } finally { cleanup(home); }
});

test('with no lock uninstall deletes nothing, not even tool state or editor skills', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    plant(root);
    put(root, KEPT_FILES);
    const before = snapshot(root);
    const r = run(['uninstall', '--yes', '--root', root]);
    assert.equal(r.code, 0);
    assert.match(parse(r).next_step, /^Nothing to remove — no .* was found/);
    assert.deepEqual(snapshot(root), before);
  } finally { cleanup(root); }
});

test('an edited skill file is removed with the rest, and so are the lock, targets file and var/sw-ai-sdk', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    writeFileSync(join(root, 'var', 'sw-ai-sdk', 'sw-setup-editors.json'), '{}\n');
    writeFileSync(join(root, SKILL), 'mine\n');
    const body = uninstall(root);
    assert.deepEqual(keptFiles(body.kept), []);
    assert.equal(exists(root, SKILL), false);
    assert.equal(exists(root, 'var/sw-ai-sdk'), false);
  } finally { cleanup(root); }
});

test('without var/, a full uninstall removes .sw-ai-sdk', () => {
  const root = hostRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    writeFileSync(join(root, '.sw-ai-sdk', 'sw-setup-editors.json'), '{}\n');
    uninstall(root);
    assert.equal(exists(root, '.sw-ai-sdk'), false);
  } finally { cleanup(root); }
});

test('GITIGNORE_LINES equals the block in sw-setup rows.md', () => {
  const rows = readFileSync(join(PKG_ROOT, 'skills', 'sw-setup', 'reference', 'rows.md'), 'utf8');
  const section = rows.split(/^## 11\. `\.gitignore`/m)[1];
  const block = section.match(/```\n([\s\S]*?)```/)[1];
  assert.deepEqual(block.split('\n').map((l) => l.trim()).filter(Boolean), GITIGNORE_LINES);
});

test('a sw-* folder install created goes whole, user files inside it included; shared folders stay unless empty; top-level folders stay', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ALL_AGENT_FLAGS);
    assert.ok(readLock(root).created_dirs.includes('.claude/skills/sw-setup'));
    put(root, { '.claude/skills/sw-setup/mine.md': 'mine\n', '.agents/skills/own/x.md': 'x\n' });
    uninstall(root);
    assert.equal(exists(root, '.claude/skills/sw-setup'), false);
    assert.equal(exists(root, '.agents/skills/own/x.md'), true);
    for (const d of ['.agents/skills', '.claude/skills']) assert.equal(exists(root, d), d === '.agents/skills', d);
    for (const d of ['.vscode', '.codex', '.cursor', '.github']) assert.equal(exists(root, d), true, d);
    for (const d of ['.codex/skills', '.cursor/skills', '.github/skills']) assert.equal(exists(root, d), false, d);
  } finally { cleanup(root); }
});

test('top-level folders are never removed, even when install created them', () => {
  const root = shopwareRepo();
  try {
    install(root, ALL_AGENT_FLAGS);
    for (const d of ['.agents', '.claude', '.codex', '.cursor', '.github', '.vscode']) assert.ok(exists(root, d), d);
    uninstall(root);
    for (const d of ['.agents', '.claude', '.codex', '.cursor', '.github', '.vscode']) assert.equal(exists(root, d), true, d);
    assert.deepEqual(readdirSync(join(root, '.claude')), []);
    assert.equal(readLock(root), null);
  } finally { cleanup(root); }
});

test('a pre-existing folder survives; only the files install wrote in it go', () => {
  const root = shopwareRepo({ dirs: ['.claude/skills'], files: { '.claude/skills/own/SKILL.md': 'mine\n' } });
  try {
    install(root, ['--agent', 'claude-code']);
    assert.ok(!readLock(root).created_dirs.includes('.claude/skills'));
    uninstall(root);
    assert.equal(exists(root, '.claude/skills/own/SKILL.md'), true);
    assert.equal(exists(root, '.claude/skills/sw-setup'), false);
  } finally { cleanup(root); }
});

test('a different file that existed before install is recorded as foreign and kept', () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { [SKILL]: 'my own\n' } });
  try {
    install(root, ['--agent', 'claude-code']);
    assert.ok(readLock(root).foreign.some((f) => f.target === SKILL && /^existed before install/.test(f.reason)));
    const body = uninstall(root);
    assert.equal(readFileSync(join(root, SKILL), 'utf8'), 'my own\n');
    assert.ok(body.kept.some((k) => k.target === SKILL && /^existed before install/.test(k.reason)));
    assert.equal(readLock(root), null);
  } finally { cleanup(root); }
});

test('rule arrays install creates inside existing objects are removed again, byte for byte', () => {
  const original = `${JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [] } }, null, 2)}\n`;
  const root = shopwareRepo({ dirs: ['.claude'], files: { '.claude/settings.json': original } });
  try {
    install(root, ['--agent', 'claude-code']);
    uninstall(root);
    assert.equal(readFileSync(join(root, '.claude', 'settings.json'), 'utf8'), original);
  } finally { cleanup(root); }
});

test('a config file that is no longer valid JSON is kept and listed as not rewritable', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    writeFileSync(join(root, '.mcp.json'), '{ not json');
    const body = uninstall(root);
    assert.ok(body.kept.some((k) => k.target === '.mcp.json' && /^could not rewrite/.test(k.reason)));
    assert.equal(readFileSync(join(root, '.mcp.json'), 'utf8'), '{ not json');
  } finally { cleanup(root); }
});

test('an error keeps only the failed entries in the lock, and a re-run finishes', POSIX_ONLY, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    writeFileSync(join(root, 'specs'), 'not a folder\n');
    const first = run(['uninstall', '--yes', '--root', root]);
    assert.notEqual(first.code, 0);
    assert.ok(readLock(root));
    rmSync(join(root, 'specs'));
    assert.equal(run(['uninstall', '--yes', '--root', root]).code, 0);
    assert.equal(readLock(root), null);
  } finally { cleanup(root); }
});

test('uninstall never follows or removes a symlinked purge path', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    put(out, { 'rfp/z': 'z\n', 'shots/y': 'y\n' });
    mkdirSync(join(root, 'specs'), { recursive: true });
    symlinkSync(join(out, 'rfp'), join(root, 'specs', '.rfp'));
    symlinkSync(join(out, 'shots'), join(root, 'var', 'verification-screenshots'));
    const body = uninstall(root);
    assert.equal(exists(out, 'rfp/z'), true);
    assert.equal(exists(out, 'shots/y'), true);
    const kept = body.kept.map((k) => k.target);
    assert.ok(kept.includes('specs/.rfp') && kept.includes('var/verification-screenshots'));
    assert.equal(body.purged.includes('specs/.rfp'), false);
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('a symlinked skill dir is a conflict, never written through, recorded as foreign and kept', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    put(out, { 'mine/SKILL.md': 'theirs\n' });
    mkdirSync(join(root, '.claude', 'skills'), { recursive: true });
    symlinkSync(join(out, 'mine'), join(root, '.claude', 'skills', 'sw-setup'));
    assert.equal(run(['install', '--agent', 'claude-code', '--root', root]).code, 0);
    assert.equal(readdirSync(join(out, 'mine')).length, 1);
    assert.ok(readLock(root).foreign.some((f) => f.target === SKILL && /^symlink/.test(f.reason)));
    const body = uninstall(root);
    assert.equal(lstatSync(join(root, '.claude', 'skills', 'sw-setup')).isSymbolicLink(), true);
    assert.equal(readFileSync(join(out, 'mine', 'SKILL.md'), 'utf8'), 'theirs\n');
    assert.ok(body.kept.some((k) => k.target === SKILL && /^symlink/.test(k.reason)));
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('a sw-* folder with a symlink inside, or behind one, is kept whole', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    symlinkSync(out, join(root, '.claude', 'skills', 'sw-setup', 'mine'));
    const body = uninstall(root);
    assert.equal(exists(root, SKILL), true);
    assert.ok(body.kept.some((k) => k.target === '.claude/skills/sw-setup' && /^symlink/.test(k.reason)));
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('a lock behind a symlinked var/ stays and is listed as kept', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    renameSync(join(root, 'var'), join(out, 'var'));
    symlinkSync(join(out, 'var'), join(root, 'var'));
    const body = uninstall(root);
    assert.equal(exists(out, 'var/sw-ai-sdk/harness.lock.json'), true);
    assert.ok(body.kept.some((k) => k.target === 'var/sw-ai-sdk/harness.lock.json' && /^symlink/.test(k.reason)));
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('a missing purge path under a symlinked var/ is not reported', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: [] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    renameSync(join(root, 'var'), join(out, 'var'));
    symlinkSync(join(out, 'var'), join(root, 'var'));
    const body = uninstall(root);
    assert.deepEqual(keptFiles(body.kept).map((k) => k.target).sort(), ['var/sw-ai-sdk/harness.lock.json', 'var/sw-ai-sdk/sw-ecosystem-agentic-harness.json']);
    assert.equal(body.purged.length, 0);
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('a symlinked CLAUDE.md is left untouched; the router block goes to AGENTS.md', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { 'AGENTS.md': '# mine\n' } });
  try {
    symlinkSync('AGENTS.md', join(root, 'CLAUDE.md'));
    install(root, ['--agent', 'claude-code']);
    assert.equal(lstatSync(join(root, 'CLAUDE.md')).isSymbolicLink(), true);
    assert.notEqual(readFileSync(join(root, 'AGENTS.md'), 'utf8'), '# mine\n');
  } finally { cleanup(root); }
});

test('a real root CLAUDE.md keeps the block when .claude/CLAUDE.md is a symlink', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { 'CLAUDE.md': '# mine\n', 'AGENTS.md': '# agents\n', 'other.md': 'x\n' } });
  try {
    symlinkSync('../other.md', join(root, '.claude', 'CLAUDE.md'));
    install(root, ['--agent', 'claude-code']);
    assert.notEqual(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), '# mine\n');
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), '# agents\n');
  } finally { cleanup(root); }
});

test('a symlinked AGENTS.md is never written through; its target is untouched', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { 'real.md': '# real\n' } });
  try {
    symlinkSync('real.md', join(root, 'AGENTS.md'));
    install(root, ['--agent', 'codex']);
    assert.equal(lstatSync(join(root, 'AGENTS.md')).isSymbolicLink(), true);
    assert.equal(readFileSync(join(root, 'real.md'), 'utf8'), '# real\n');
    uninstall(root);
    assert.equal(lstatSync(join(root, 'AGENTS.md')).isSymbolicLink(), true);
    assert.equal(readFileSync(join(root, 'real.md'), 'utf8'), '# real\n');
  } finally { cleanup(root); }
});

test('a file behind a symlinked folder is kept and the target stays intact', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    renameSync(join(root, '.claude', 'skills'), join(out, 'skills'));
    symlinkSync(join(out, 'skills'), join(root, '.claude', 'skills'));
    const body = uninstall(root);
    assert.equal(exists(out, 'skills/sw-setup/SKILL.md'), true);
    assert.ok(body.kept.some((k) => k.target.startsWith('.claude/skills') && /^symlink/.test(k.reason)));
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('uninstall removes a file with its edits; apply keeps an edited file', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    writeFileSync(join(root, SKILL), 'edited\n');
    run(['apply', '--yes', '--agent', 'claude-code', '--root', root]);
    assert.equal(readFileSync(join(root, SKILL), 'utf8'), 'edited\n');
    uninstall(root);
    assert.equal(exists(root, SKILL), false);
  } finally { cleanup(root); }
});

test('an empty shared folder install created is removed; one holding a user file stays', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'copilot']);
    const lock = readLock(root);
    assert.ok(lock.created_dirs.includes('.github/agents'));
    put(root, { '.github/agents/mine.agent.md': 'mine\n' });
    uninstall(root);
    assert.equal(exists(root, '.github/agents/mine.agent.md'), true);
    assert.equal(exists(root, '.github/skills'), false);
  } finally { cleanup(root); }
});

test('a pre-existing user file in a harness path is recorded in the lock and survives uninstall', () => {
  const root = shopwareRepo({ dirs: ['.claude'], files: { [SKILL]: 'my own\n' } });
  try {
    install(root, ['--agent', 'claude-code']);
    assert.ok(readLock(root).foreign.some((f) => f.target === SKILL));
    uninstall(root);
    assert.equal(readFileSync(join(root, SKILL), 'utf8'), 'my own\n');
  } finally { cleanup(root); }
});

test('the fixed list goes: tool state, both editor skills in every skills dir, targets file and the setup note', () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  try {
    install(root, ['--agent', 'claude-code']);
    plant(root);
    writeFileSync(join(root, 'var', 'sw-ai-sdk', 'sw-setup-editors.json'), '{}\n');
    const body = uninstall(root);
    for (const d of [...PURGED_DIRS, ...EDITOR_DIRS]) assert.equal(exists(root, d), false, d);
    assert.equal(exists(root, 'var/sw-ai-sdk'), false);
    assert.equal(body.errors.length, 0);
  } finally { cleanup(root); }
});

test('created folders that stay are listed as kept with the reason', () => {
  const root = shopwareRepo();
  try {
    install(root, ['--agent', 'claude-code']);
    put(root, { '.claude/skills/own/x.md': 'x\n' });
    const kept = uninstall(root).kept;
    assert.ok(kept.some((k) => k.target === '.claude' && k.reason === 'top-level folder — never removed'));
    assert.ok(kept.some((k) => k.target === '.claude/skills' && k.reason === 'holds your files'));
  } finally { cleanup(root); }
});

test('a symlinked .sw-ai-sdk is never written through or removed, by apply or uninstall', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    put(out, { 'harness.lock.json': readFileSync(join(root, 'var/sw-ai-sdk/harness.lock.json'), 'utf8'), 'sw-ecosystem-agentic-harness.json': '{}\n' });
    symlinkSync(out, join(root, '.sw-ai-sdk'));
    const before = snapshot(out);
    assert.equal(run(['apply', '--yes', '--agent', 'claude-code', '--root', root]).code, 0);
    assert.deepEqual(snapshot(out), before);
    const r = run(['uninstall', '--yes', '--root', root]);
    assert.equal(r.code, 0);
    assert.deepEqual(snapshot(out), before);
    assert.equal(lstatSync(join(root, '.sw-ai-sdk')).isSymbolicLink(), true);
    const kept = parse(r).kept.map((k) => k.target);
    assert.ok(kept.includes('.sw-ai-sdk/harness.lock.json') && kept.includes('.sw-ai-sdk/sw-ecosystem-agentic-harness.json'));
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('a sw-* folder replaced by a symlink to a file is kept, and uninstall still exits 0', SYMLINKS, () => {
  const root = shopwareRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    install(root, ['--agent', 'claude-code']);
    put(out, { 'f.txt': 'mine\n' });
    rmSync(join(root, '.claude', 'skills', 'sw-setup'), { recursive: true });
    symlinkSync(join(out, 'f.txt'), join(root, '.claude', 'skills', 'sw-setup'));
    const r = run(['uninstall', '--yes', '--root', root]);
    assert.equal(r.code, 0);
    assert.equal(lstatSync(join(root, '.claude', 'skills', 'sw-setup')).isSymbolicLink(), true);
    assert.ok(parse(r).kept.some((k) => k.target === '.claude/skills/sw-setup'));
    assert.equal(readFileSync(join(out, 'f.txt'), 'utf8'), 'mine\n');
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});

test('apply refuses when var/ is a symlink and writes nothing outside the project', SYMLINKS, () => {
  const root = hostRepo({ dirs: ['.claude'] });
  const out = mkdtempSync(join(tmpdir(), 'sw-ah-out-'));
  try {
    symlinkSync(out, join(root, 'var'));
    const r = run(['apply', '--yes', '--agent', 'claude-code', '--root', root]);
    assert.notEqual(r.code, 0);
    assert.deepEqual(readdirSync(out), []);
    assert.equal(exists(root, '.claude/skills'), false);
    assert.notEqual(run(['agents', '--agent', 'claude-code', '--root', root]).code, 0);
    assert.deepEqual(readdirSync(out), []);
  } finally { cleanup(root); rmSync(out, { recursive: true, force: true }); }
});
