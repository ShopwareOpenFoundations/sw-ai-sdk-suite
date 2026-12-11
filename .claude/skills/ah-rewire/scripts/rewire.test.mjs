// node --test .claude/skills/ah-rewire/scripts/
//
// Every test builds a throw-away SDK root with the two units as fixture folders
// at their real relative paths and an empty target project in <sdk>/shopware-project,
// so the real reference/wiring.json is what gets exercised. The harness CLI is a stub
// that mimics the real installer's create/unchanged/drift ladder, its placeholder
// substitution and its output contract.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { apply, check, discover, kbToml, main, makeCtx, rewrite, status, withNote, EXIT_DIFF, EXIT_FAIL, EXIT_OK } from './rewire.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIRING_PATH = path.join(HERE, '..', 'reference', 'wiring.json');
const wiring = () => JSON.parse(fs.readFileSync(WIRING_PATH, 'utf8'));
const W = wiring();
const HARNESS = W.units.harness.path;
const KB = W.units.kb.path;
const PH = W.units.harness.placeholder;

const HARNESS_CLI = `#!/usr/bin/env node
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JSON = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));
const argv = process.argv.slice(2);
if (argv[0] === '--help') { console.log('usage: cli <command>\\n  apply --yes [--agent <a>] [--root <path>]\\n  status'); process.exit(0); }
if (argv[0] !== 'apply') { console.log('unknown'); process.exit(2); }
const root = argv[argv.indexOf('--root') + 1];
const agents = argv.flatMap((a, i) => a === '--agent' ? [argv[i + 1]] : []);
const lockPath = path.join(root, '.agents/sw-agentic-harness.lock');
const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : { version: '0.0.0', files: {} };
const sha = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex');
const actions = []; const summary = { created: 0, updated: 0, unchanged: 0, conflict: 0, drift: 0, manual: 0, failed: 0 };
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
const MAP = { 'claude-code': [['skills', '.claude/skills'], ['agents', '.claude/agents']], codex: [['skills', '.agents/skills'], ['adapters/codex', '.codex/agents']], copilot: [['skills', '.github/skills'], ['adapters/copilot', '.github/agents']] };
const KB_ENTRY = { type: 'stdio', command: 'npx', args: ['-y', '@shopware-ag/sw-dev-knowledge-base-mcp@latest', '--project-wiki', 'docs/project-wiki'] };
for (const host of agents) {
  for (const [srcDir, dst] of MAP[host] ?? []) {
    for (const f of walk(path.join(PKG, srcDir))) {
      const rel = path.posix.join(dst, path.relative(path.join(PKG, srcDir), f).split(path.sep).join('/'));
      const shipped = Buffer.from(fs.readFileSync(f, 'utf8').replaceAll(${JSON.stringify(PH)}, PKG_JSON.name + '@' + PKG_JSON.version)); const hash = sha(shipped);
      const target = path.join(root, rel); const cur = fs.existsSync(target) ? fs.readFileSync(target) : null;
      const locked = lock.files[rel];
      let state;
      if (cur === null) state = 'created';
      else if (sha(cur) === hash) state = 'unchanged';
      else if (!locked) state = 'conflict';
      else if (locked.hash !== sha(cur)) state = 'drift';
      else state = 'updated';
      if (state === 'created' || state === 'updated') {
        fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, shipped);
        lock.files[rel] = { host, source: path.relative(PKG, f).split(path.sep).join('/'), hash, bytes: shipped.length, created_file: true };
      }
      summary[state] += 1; actions.push({ target: rel, state, kind: 'file-copy' });
    }
  }
}
const put = (file, fn) => { const p = path.join(root, file); if (fs.existsSync(p)) return; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, fn()); summary.created += 1; };
if (agents.includes('claude-code')) put('.mcp.json', () => JSON.stringify({ mcpServers: { playwright: { type: 'stdio', command: 'npx', args: ['-y', '@playwright/mcp@latest'] }, ShopwareDevKnowledgeBase: KB_ENTRY } }, null, 2) + '\\n');
if (agents.includes('cursor')) put('.cursor/mcp.json', () => JSON.stringify({ mcpServers: { ShopwareDevKnowledgeBase: KB_ENTRY } }, null, 2) + '\\n');
if (agents.includes('copilot')) put('.vscode/mcp.json', () => JSON.stringify({ servers: { ShopwareDevKnowledgeBase: KB_ENTRY } }, null, 2) + '\\n');
if (agents.includes('codex')) put('.codex/config.toml', () => '[mcp_servers.playwright]\\ncommand = "npx"\\nargs = ["-y", "@playwright/mcp@latest"]\\n\\n[mcp_servers.ShopwareDevKnowledgeBase]\\ncommand = "npx"\\nargs = ["-y", "@shopware-ag/sw-dev-knowledge-base-mcp@latest", "--project-wiki", ' + JSON.stringify('docs/project-wiki') + ']\\n');
fs.mkdirSync(path.dirname(lockPath), { recursive: true }); fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2));
console.log(JSON.stringify({ ok: true, command: 'apply', summary, actions, next_step: 'restart' }));
`;

const skill = (name, body) => `---\nname: ${name}\ndescription: fixture\n---\n\n# ${name}\n\n${body}\n`;

function write(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return abs;
}

/** The SDK repository root that holds a target project's folder: units live in `U(target)`. */
const posixPath = (p) => p.split(path.sep).join('/');
const U = (target) => path.dirname(target);
const C = (target, opts = {}) => makeCtx(target, { sdk: U(target), ...opts });

/** Builds <sdk>/{two units, README.md} and an empty <sdk>/shopware-project; returns the target. */
function mkRoot() {
  const sdk = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-rewire-'));
  const root = path.join(sdk, 'shopware-project');
  fs.mkdirSync(root);
  // harness
  write(sdk, `${HARNESS}/package.json`, JSON.stringify({ name: W.units.harness.package, version: '9.9.9', bin: { x: 'bin/cli.mjs' } }));
  write(sdk, `${HARNESS}/bin/cli.mjs`, HARNESS_CLI);
  write(sdk, `${HARNESS}/README.md`, '# fixture\n');
  write(sdk, `${HARNESS}/project/config/mcp-servers.json`, JSON.stringify({ servers: [
    { name: 'playwright', package: '@playwright/mcp@latest', args: ['-y', '@playwright/mcp@latest'] },
    { name: W.units.kb.mcp.name, package: `${W.units.kb.package}@latest`, args: ['-y', `${W.units.kb.package}@latest`], projectWikiFlag: W.units.kb.mcp.args[0], projectWikiDefault: W.units.kb.mcp.args[1] },
  ] }));
  write(sdk, `${HARNESS}/skills/sw-setup/SKILL.md`, skill('sw-setup', `Run \`npx -y ${W.units.harness.package}@latest status\`.`));
  write(sdk, `${HARNESS}/skills/sw-setup/reference/rows.md`, `# rows\n\n\`npx -y ${PH} sw-tender-discovery-tool poll\`\n`);
  write(sdk, `${HARNESS}/skills/sw-specs-editor/SKILL.md`, `---\nname: sw-specs-editor\nallowed-tools: Read Bash(npx -y ${PH} sw-specs-editor *)\n---\n\n# sw-specs-editor\n\nRun \`npx -y ${PH} sw-specs-editor guide\` first.\n`);
  write(sdk, `${HARNESS}/skills/sw-plain/SKILL.md`, skill('sw-plain', 'No package calls here.'));
  write(sdk, `${HARNESS}/agents/sw-qa-engineer.md`, '---\nname: sw-qa-engineer\n---\n\n# QA\n');
  write(sdk, `${HARNESS}/adapters/codex/sw-qa-engineer.toml`, `name = "sw-qa-engineer"\ninstructions = "Run npx -y ${PH} sw-specs-editor guide"\n`);
  // kb
  write(sdk, `${KB}/package.json`, JSON.stringify({ name: W.units.kb.package, version: '1.2.3', bin: { kb: 'dist/server.js' } }));
  write(sdk, `${KB}/src/server.ts`, 'export {};\n');
  write(sdk, `${KB}/dist/server.js`, '// bundle\n');
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(path.join(sdk, KB, 'dist/server.js'), later, later);
  // the fixtures
  write(sdk, `${W.fixtures.from}/rfp-0001-fixture.xlsx`, 'xlsx-v2');
  write(sdk, `${W.fixtures.from}/0001-fixture.md`, '# fixture\n');
  // the SDK root's own docs, and the target's .mcp.json as the installer left it
  write(sdk, 'README.md', `See ${HARNESS}/README.md.\n`);
  write(root, '.mcp.json', `{\n    "mcpServers": {\n        "playwright": { "type": "stdio", "command": "npx", "args": ["-y", "@playwright/mcp@latest"] },\n        "${W.units.kb.mcp.name}": { "type": "stdio", "command": "npx", "args": ["-y", "${W.units.kb.package}@latest", "--project-wiki", "/x/docs/project-wiki"] }\n    }\n}\n`);
  return root;
}

const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const kinds = (diffs) => diffs.map((d) => d.kind).sort();

// ------------------------------------------------------------------ discover / check

test('discover sees the two unit folders, their CLIs, skills and npx calls', () => {
  const root = mkRoot();
  const d = discover(C(root), W);
  assert.deepEqual(Object.keys(d.units).sort(), [HARNESS, KB].sort());
  assert.equal(d.units[HARNESS].package, W.units.harness.package);
  assert.deepEqual(d.units[HARNESS].bins, ['bin/cli.mjs']);
  assert.deepEqual(d.units[HARNESS].skills, ['sw-plain', 'sw-setup', 'sw-specs-editor']);
  assert.deepEqual(d.units[HARNESS].agents, ['sw-qa-engineer']);
  assert.match(d.units[HARNESS].usage, /apply/);
  assert.equal(d.units[KB].usage, null, 'a dist/ bundle is never started');
  assert.equal(d.units[KB].distServer, true);
  assert.equal(d.units[KB].distStale, false);
  assert.deepEqual(d.units[HARNESS].npx, [W.units.harness.package], 'the placeholder form is not an npx package');
  assert.ok(d.references.some((r) => r.file === 'README.md' && r.exists));
  write(U(root), '.claude/skills/ah-x/SKILL.md', `see ${HARNESS}/gone.md and ${HARNESS}/package.json\n`);
  write(U(root), '.claude/skills/ah-x/reference/r.md', `see ${KB}/gone-too.md\n`);
  write(U(root), '.claude/skills/ah-x/scripts/x.test.mjs', `fixture path ${HARNESS}/fixture-only.md\n`);
  const refs = discover(C(root), W).references.filter((r) => !r.exists).map((r) => `${r.file} ${r.ref}`).sort();
  assert.deepEqual(refs, [`.claude/skills/ah-x/SKILL.md ${HARNESS}/gone.md`, `.claude/skills/ah-x/reference/r.md ${KB}/gone-too.md`], 'scripts/ is never scanned');
});

test('a unit folder name inside a longer path is not a reference to the root folder', () => {
  const root = mkRoot();
  write(U(root), '.claude/skills/ah-x/SKILL.md', `nested skills/${HARNESS}/SKILL.md and ../${KB}/gone.md and ${KB}/gone.md\n`);
  const refs = discover(C(root), W).references.filter((r) => r.file === '.claude/skills/ah-x/SKILL.md').map((r) => r.ref);
  assert.deepEqual(refs, [`${KB}/gone.md`], 'only the path that starts at the unit folder counts');
});

test('check is clean on a fixture that matches the wiring', () => {
  assert.deepEqual(check(C(mkRoot()), W), []);
});

test('check reports each structural difference by kind', () => {
  const root = mkRoot();
  // package renamed + cli moved on the KB factory
  write(U(root), `${KB}/package.json`, JSON.stringify({ name: '@shopware-ag/sw-dev-knowledge-base-mcp-next', version: '1.0.0', bin: { x: 'cli/main.mjs' } }));
  // a fifth checkout nobody wired
  write(U(root), 'sw-new-thing/package.json', JSON.stringify({ name: '@shopware-ag/sw-new-thing', version: '0.0.1' }));
  // the harness now registers the KB under another flag
  const mcp = JSON.parse(read(U(root), `${HARNESS}/project/config/mcp-servers.json`));
  mcp.servers[1].projectWikiFlag = '--wiki';
  write(U(root), `${HARNESS}/project/config/mcp-servers.json`, JSON.stringify(mcp));
  // a shipped skill calls a package no unit provides
  write(U(root), `${HARNESS}/skills/sw-plain/SKILL.md`, skill('sw-plain', 'Run `npx -y @shopware-ag/sw-ghost@latest go`.'));
  // a root file points at something gone
  write(U(root), 'README.md', `See ${HARNESS}/gone/README.md.\n`);
  // kb src newer than dist
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(path.join(U(root), KB, 'src/server.ts'), later, later);

  const diffs = check(C(root), W);
  assert.deepEqual(kinds(diffs), ['cli-moved', 'dangling-reference', 'kb-dist-stale', 'mcp-server-changed', 'override-unmapped', 'package-renamed', 'unit-unknown'].sort());
  assert.equal(diffs.find((d) => d.kind === 'unit-unknown').observed, 'sw-new-thing');
  assert.equal(diffs.find((d) => d.kind === 'override-unmapped').observed, '@shopware-ag/sw-ghost');
  assert.equal(diffs.find((d) => d.kind === 'dangling-reference').observed, `${HARNESS}/gone/README.md`);
});

test('check reports a missing unit folder and a CLI that lost its install command', () => {
  const root = mkRoot();
  fs.rmSync(path.join(U(root), KB), { recursive: true });
  write(U(root), `${HARNESS}/bin/cli.mjs`, '#!/usr/bin/env node\nconsole.log("usage: cli status|plan");\n');
  const diffs = check(C(root), W);
  assert.deepEqual(kinds(diffs), ['install-command-gone', 'unit-missing']);
  assert.match(diffs.find((d) => d.kind === 'unit-missing').detail, /not in the repository root/);
});

test('check reports a missing fixtures folder and apply refuses', () => {
  const root = mkRoot();
  fs.rmSync(path.join(U(root), W.fixtures.from), { recursive: true });
  assert.deepEqual(kinds(check(C(root), W)), ['fixtures-missing']);
  assert.equal(apply(C(root), W).code, EXIT_DIFF);
});

// ------------------------------------------------------------------ overrides

test('rewrite maps every npx call and the installer placeholder to the unit CLI', () => {
  const text = `allowed-tools: Bash(npx -y ${W.units.harness.package}@0.5.0 sw-specs-editor *) Bash(npx -y ${PH} sw-specs-editor *)\n\nnpx -y ${W.units.harness.package}@latest guide\nnpx -y ${PH} sw-tender-discovery-tool poll\nnpx -y ${W.units.kb.package}@latest\n`;
  const ctx = C(mkRoot());
  const out = rewrite(text, W, ctx);
  assert.equal(out.match(new RegExp(`Bash\\(node ../${HARNESS}/bin/cli.mjs sw-specs-editor \\*\\)`, 'g')).length, 2);
  assert.match(out, new RegExp(`node ../${HARNESS}/bin/cli.mjs guide`));
  assert.match(out, new RegExp(`node ../${HARNESS}/bin/cli.mjs sw-tender-discovery-tool poll`));
  assert.match(out, new RegExp(`node ../${KB}/dist/server.js\n`));
  assert.ok(!out.includes(PH), 'no placeholder left');
  assert.equal(rewrite(out, W, ctx), out, 'idempotent');
  const abs = rewrite(text, W, C(mkRoot(), { paths: 'absolute' }));
  assert.match(abs, new RegExp(`Bash\\(node /[^ ]+/${HARNESS}/bin/cli.mjs sw-specs-editor \\*\\)`), 'absolute form names the unit under the SDK root');
});

test('withNote inserts the note once under the first heading', () => {
  const once = withNote('---\nname: x\n---\n\n# x\n\nbody\n', W.overrideNote);
  assert.equal(once.split(W.overrideNote).length, 2);
  assert.match(once, /# x\n\n> \*\*Local dev override/);
  assert.equal(withNote(once, W.overrideNote), once);
});

// ------------------------------------------------------------------ apply

test('apply installs every host from the units, overrides the copies and rewires every KB entry; a second run is a no-op', () => {
  const root = mkRoot();
  const first = apply(C(root), W);
  assert.equal(first.code, EXIT_OK, JSON.stringify(first.result.errors));
  assert.equal(first.result.units.harness.detail.created, 17);
  assert.deepEqual(Object.keys(first.result.units), ['harness', 'kb']);
  const setup = read(root, '.claude/skills/sw-setup/SKILL.md');
  assert.match(setup, new RegExp(`node ../${HARNESS}/bin/cli.mjs status`));
  assert.ok(setup.includes(W.overrideNote));
  assert.ok(!read(root, '.claude/skills/sw-plain/SKILL.md').includes(W.overrideNote), 'untouched files get no note');
  assert.match(read(root, '.claude/skills/sw-setup/reference/rows.md'), new RegExp(`node ../${HARNESS}/bin/cli.mjs sw-tender-discovery-tool poll`));
  const se = read(root, '.claude/skills/sw-specs-editor/SKILL.md');
  assert.match(se, new RegExp(`Bash\\(node ../${HARNESS}/bin/cli.mjs sw-specs-editor \\*\\)`), 'permission line points at the tree');
  assert.match(se, new RegExp(`node ../${HARNESS}/bin/cli.mjs sw-specs-editor guide`), 'the editor call points at the tree, not at a version');
  assert.ok(!se.includes(PH) && !se.includes('@9.9.9'), 'no placeholder and no version left');
  const mcpText = read(root, '.mcp.json');
  const mcp = JSON.parse(mcpText);
  assert.equal(mcp.mcpServers.playwright.command, 'npx');
  assert.deepEqual(mcp.mcpServers[W.units.kb.mcp.name], { type: 'stdio', command: 'sh', args: ['-c', `cd "$CLAUDE_PROJECT_DIR" 2>/dev/null; exec node "../${KB}/dist/server.js" --project-wiki docs/project-wiki`] });
  assert.match(mcpText, /^    "mcpServers"/m, 'indent preserved');
  assert.ok(first.result.overridden.includes(`.mcp.json#${W.units.kb.mcp.name}`));
  // the other hosts: skills copies, the Codex agent, absolute KB entries
  for (const dir of ['.agents/skills', '.github/skills']) assert.match(read(root, `${dir}/sw-setup/SKILL.md`), new RegExp(`node ../${HARNESS}/bin/cli.mjs status`), dir);
  assert.match(read(root, '.codex/agents/sw-qa-engineer.toml'), new RegExp(`node ../${HARNESS}/bin/cli.mjs sw-specs-editor guide`));
  const kbAbs = { type: 'stdio', command: 'node', args: [path.join(U(root), KB, 'dist/server.js'), '--project-wiki', 'docs/project-wiki'] };
  assert.deepEqual(JSON.parse(read(root, '.cursor/mcp.json')).mcpServers[W.units.kb.mcp.name], kbAbs);
  assert.deepEqual(JSON.parse(read(root, '.vscode/mcp.json')).servers[W.units.kb.mcp.name], kbAbs);
  const toml = read(root, '.codex/config.toml');
  assert.ok(toml.includes(`[mcp_servers.${W.units.kb.mcp.name}]\ncommand = "node"\nargs = [${JSON.stringify(kbAbs.args[0])}, "--project-wiki", ${JSON.stringify(kbAbs.args[2])}]`));
  assert.ok(toml.includes('[mcp_servers.playwright]\ncommand = "npx"'), 'other servers untouched');
  assert.ok(fs.existsSync(path.join(root, '.agents/sw-agentic-harness.lock')), 'lock under .agents/');
  // unit sources untouched
  assert.ok(!read(U(root), `${HARNESS}/skills/sw-setup/SKILL.md`).includes('node ../'));

  const before = fs.statSync(path.join(root, '.claude/skills/sw-setup/SKILL.md')).mtimeMs;
  const second = apply(C(root), W);
  assert.equal(second.code, EXIT_OK);
  assert.deepEqual(second.result.cleared, []);
  assert.deepEqual(second.result.overridden, []);
  assert.equal(second.result.units.harness.detail.created, 0);
  assert.equal(second.result.units.harness.detail.overridden, 10);
  assert.equal(fs.statSync(path.join(root, '.claude/skills/sw-setup/SKILL.md')).mtimeMs, before, 'nothing rewritten');
});

test('a source edit in a checkout reaches the installed copy on the next apply', () => {
  const root = mkRoot();
  apply(C(root), W);
  write(U(root), `${HARNESS}/skills/sw-setup/SKILL.md`, skill('sw-setup', `Changed. \`npx -y ${W.units.harness.package}@latest plan\``));
  write(U(root), `${HARNESS}/skills/sw-specs-editor/SKILL.md`, `---\nname: sw-specs-editor\n---\n\n# sw-specs-editor\n\nv2 \`npx -y ${PH} sw-specs-editor guide\`\n`);
  const r = apply(C(root), W);
  assert.equal(r.code, EXIT_OK, JSON.stringify(r.result.errors));
  assert.deepEqual(r.result.cleared.sort(), ['.agents/skills/sw-setup/SKILL.md', '.agents/skills/sw-specs-editor/SKILL.md', '.claude/skills/sw-setup/SKILL.md', '.claude/skills/sw-specs-editor/SKILL.md', '.github/skills/sw-setup/SKILL.md', '.github/skills/sw-specs-editor/SKILL.md']);
  assert.match(read(root, '.claude/skills/sw-setup/SKILL.md'), new RegExp(`Changed\\. \`node ../${HARNESS}/bin/cli.mjs plan\``));
  assert.match(read(root, '.claude/skills/sw-specs-editor/SKILL.md'), new RegExp(`v2 \`node ../${HARNESS}/bin/cli.mjs sw-specs-editor guide\``));
});

test('a hand-edited installed copy blocks apply until --force discards it', () => {
  const root = mkRoot();
  apply(C(root), W);
  write(root, '.claude/skills/sw-plain/SKILL.md', skill('sw-plain', 'edited at the root by hand'));
  write(root, '.claude/skills/sw-specs-editor/SKILL.md', '# hand-edited editor skill\n');
  const blocked = apply(C(root), W);
  assert.equal(blocked.code, EXIT_DIFF);
  assert.deepEqual(blocked.result.drift.sort(), ['.claude/skills/sw-plain/SKILL.md', '.claude/skills/sw-specs-editor/SKILL.md']);
  assert.match(read(root, '.claude/skills/sw-plain/SKILL.md'), /edited at the root/, 'nothing deleted without --force');
  const dry = apply(C(root), W, { force: true, dryRun: true });
  assert.equal(dry.code, EXIT_OK);
  assert.match(read(root, '.claude/skills/sw-plain/SKILL.md'), /edited at the root/, 'dry run writes nothing');
  const forced = apply(C(root), W, { force: true });
  assert.equal(forced.code, EXIT_OK, JSON.stringify(forced.result.errors));
  assert.match(read(root, '.claude/skills/sw-plain/SKILL.md'), /No package calls here/);
  assert.match(read(root, '.claude/skills/sw-specs-editor/SKILL.md'), new RegExp(`node ../${HARNESS}/bin/cli.mjs sw-specs-editor guide`));
});

test('a copy that equals the checkout but is unknown to the lock is adopted by reinstalling it', () => {
  const root = mkRoot();
  write(root, '.claude/skills/sw-plain/SKILL.md', read(U(root), `${HARNESS}/skills/sw-plain/SKILL.md`));
  const r = apply(C(root), W);
  assert.equal(r.code, EXIT_OK);
  assert.ok(r.result.cleared.includes('.claude/skills/sw-plain/SKILL.md'));
  const lock = JSON.parse(read(root, W.units.harness.lock));
  assert.ok(lock.files['.claude/skills/sw-plain/SKILL.md'], 'now recorded in the lock');
});

test('apply refuses while check has a blocking difference, but not for a stale KB bundle or a dangling reference', () => {
  const root = mkRoot();
  write(U(root), 'README.md', `See ${HARNESS}/gone.md.\n`);
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(path.join(U(root), KB, 'src/server.ts'), later, later);
  const ok = apply(C(root), W);
  assert.equal(ok.code, EXIT_OK);
  assert.equal(ok.result.notes.length, 2);
  fs.rmSync(path.join(U(root), KB), { recursive: true });
  const blocked = apply(C(root), W);
  assert.equal(blocked.code, EXIT_DIFF);
  assert.match(blocked.result.errors[0], /^unit-missing/);
});

test('apply replaces an old absolute-path KB entry with the portable one, then is a no-op', () => {
  const root = mkRoot();
  const name = W.units.kb.mcp.name;
  write(root, '.mcp.json', `${JSON.stringify({ mcpServers: { [name]: { type: 'stdio', command: 'node', args: ['/home/user/projects/x/sw-ai-sdk/libs/sw-dev-kb-factory/dist/server.js', '--project-wiki', '/home/user/projects/x/docs/project-wiki'] } } }, null, 2)}\n`);
  const first = apply(C(root), W);
  assert.equal(first.code, EXIT_OK);
  const entry = JSON.parse(read(root, '.mcp.json')).mcpServers[name];
  assert.equal(entry.command, 'sh');
  assert.ok(!entry.args[1].includes(root) && !entry.args[1].includes('${'));
  assert.ok(first.result.overridden.includes(`.mcp.json#${name}`));
  const text = read(root, '.mcp.json');
  const second = apply(C(root), W);
  assert.equal(read(root, '.mcp.json'), text);
  assert.ok(!second.result.overridden.includes(`.mcp.json#${name}`));
});

// ------------------------------------------------------------------ status

test('status reports each unit against the units and the installed state', () => {
  const root = mkRoot();
  let s = status(C(root), W);
  assert.equal(s.units.harness.installed, 'not installed');
  assert.match(s.units.kb.installed, /^registered as npx/);
  apply(C(root), W);
  s = status(C(root), W);
  assert.equal(s.units.harness.installed, 'in sync (14 files)');
  assert.equal(s.units.harness.overrides, 10);
  assert.equal(s.units.kb.installed, 'in sync (dist/server.js)');
  write(U(root), `${HARNESS}/skills/sw-plain/SKILL.md`, skill('sw-plain', 'moved on'));
  assert.equal(status(C(root), W).units.harness.installed, '3 stale, 0 missing of 14 files');
});

test('a target outside the SDK repository gets absolute paths, --paths overrides, and switching heals instead of drifting', () => {
  const root = mkRoot();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-rewire-out-'));
  const at = (target, paths) => makeCtx(target, { sdk: U(root), paths });
  const ctxOut = at(outside, 'auto');
  assert.equal(ctxOut.mode, 'absolute');
  assert.equal(C(root).mode, 'relative');
  assert.equal(C(root, { paths: 'absolute' }).mode, 'absolute');
  assert.equal(at(outside, 'relative').mode, 'relative');
  const r = apply(ctxOut, W);
  assert.equal(r.code, EXIT_OK, JSON.stringify(r.result.errors));
  const setup = read(outside, '.claude/skills/sw-setup/SKILL.md');
  assert.ok(setup.includes(`node ${posixPath(path.join(U(root), HARNESS))}/bin/cli.mjs status`), 'absolute unit path');
  const mcp = JSON.parse(read(outside, '.mcp.json'));
  assert.match(mcp.mcpServers[W.units.kb.mcp.name].args[1], new RegExp(`exec node "${posixPath(path.join(U(root), KB))}/dist/server.js"`));
  // same target, other form: the old copies are ours, so they are cleared and rewritten, not reported as drift
  const again = apply(at(outside, 'relative'), W);
  assert.equal(again.code, EXIT_OK, JSON.stringify(again.result));
  assert.match(read(outside, '.claude/skills/sw-setup/SKILL.md'), /node \.\.\/.*sw-agentic-harness\/bin\/cli\.mjs status/);
  assert.deepEqual(again.result.drift, []);
});

test('kbToml rewrites only the KB table and reports a config without it', () => {
  const ctx = C(mkRoot());
  const kb = W.units.kb;
  const text = '[mcp_servers.other]\ncommand = "npx"\nargs = ["-y", "x"]\n\n[mcp_servers.ShopwareDevKnowledgeBase]\ncommand = "npx"\nargs = ["-y", "p@latest"]\n';
  const out = kbToml(text, kb, ctx);
  assert.ok(out.includes('[mcp_servers.other]\ncommand = "npx"\nargs = ["-y", "x"]'));
  assert.match(out, /\[mcp_servers\.ShopwareDevKnowledgeBase\]\ncommand = "node"\nargs = \[".*dist\/server\.js", "--project-wiki", ".*docs\/project-wiki"\]\n$/);
  assert.equal(kbToml(out, kb, ctx), out, 'idempotent');
  assert.equal(kbToml('[mcp_servers.other]\ncommand = "x"\nargs = []\n', kb, ctx), null);
});

// ------------------------------------------------------------------ cli

test('main: target resolution, usage errors and exit codes', () => {
  const root = mkRoot();
  const sdk = U(root);
  const out = [];
  const write_ = (t) => out.push(t);
  const base = ['--sdk', sdk];
  assert.equal(main(['nope'], { cwd: root, write: write_ }), EXIT_FAIL);
  assert.equal(main(['check', '--bogus'], { cwd: root, write: write_ }), EXIT_FAIL);
  assert.equal(main(['check', '--paths', 'sideways'], { cwd: root, write: write_ }), EXIT_FAIL);
  assert.equal(main(['check', ...base, '--target', 'missing-folder'], { cwd: sdk, write: write_ }), EXIT_FAIL);
  assert.match(out.at(-1), /target folder does not exist/);
  assert.equal(main(['check', ...base, '--target', root, '--json'], { cwd: os.tmpdir(), write: write_ }), EXIT_OK);
  assert.deepEqual(JSON.parse(out.at(-1)).differences, []);
  assert.equal(main(['check', ...base, '--target', 'shopware-project'], { cwd: sdk, write: write_ }), EXIT_OK, 'a relative --target resolves against cwd');
  assert.equal(main(['apply', ...base, '--dry-run'], { cwd: os.tmpdir(), write: write_ }), EXIT_OK, 'the default target is <sdk>/shopware-project');
  assert.match(out.at(-1), /dry run — nothing written/);
  assert.match(out.at(-1), new RegExp(`target: ${root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(unit paths relative\\)`));
  assert.equal(main(['status', ...base, '--json'], { cwd: sdk, write: write_ }), EXIT_OK);
  assert.equal(JSON.parse(out.at(-1)).units.harness.installed, 'not installed');
  fs.rmSync(path.join(sdk, KB), { recursive: true });
  assert.equal(main(['check', ...base], { cwd: sdk, write: write_ }), EXIT_DIFF);
  assert.match(out.at(-1), /unit-missing \[kb\]/);
});

// ------------------------------------------------------------------ pruning

const lockOf = (root) => JSON.parse(read(root, W.units.harness.lock));

test('a file the checkout stopped shipping is pruned with its lock entry and emptied directory', () => {
  const root = mkRoot();
  write(U(root), `${HARNESS}/skills/sw-plain/reference/old.md`, '# old\n');
  apply(C(root), W);
  assert.ok(lockOf(root).files['.claude/skills/sw-plain/reference/old.md']);
  fs.rmSync(path.join(U(root), HARNESS, 'skills/sw-plain/reference'), { recursive: true });
  const before = status(C(root), W).orphans;
  assert.deepEqual(before, { pruned: ['.agents', '.claude', '.github'].map((d) => `${d}/skills/sw-plain/reference/old.md`), strays: [] });
  const r = apply(C(root), W);
  assert.equal(r.code, EXIT_OK, JSON.stringify(r.result.errors));
  assert.deepEqual(r.result.pruned, ['.agents', '.claude', '.github'].map((d) => `${d}/skills/sw-plain/reference/old.md`));
  assert.ok(!fs.existsSync(path.join(root, '.claude/skills/sw-plain/reference')), 'emptied directory removed');
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/sw-plain/SKILL.md')), 'siblings untouched');
  assert.equal(lockOf(root).files['.claude/skills/sw-plain/reference/old.md'], undefined);
  assert.deepEqual(status(C(root), W).orphans, { pruned: [], strays: [] });
  assert.deepEqual(apply(C(root), W).result.pruned, [], 'second run has nothing to prune');
});

test('a whole skill removed from the checkout disappears from the tree and the lock dirs', () => {
  const root = mkRoot();
  apply(C(root), W);
  const lock = lockOf(root);
  lock.dirs = ['.claude', '.claude/skills', '.claude/skills/sw-plain', '.claude/skills/sw-setup', '.claude/agents'];
  write(root, W.units.harness.lock, JSON.stringify(lock));
  fs.rmSync(path.join(U(root), HARNESS, 'skills/sw-plain'), { recursive: true });
  const r = apply(C(root), W);
  assert.equal(r.code, EXIT_OK);
  assert.deepEqual(r.result.pruned, ['.agents', '.claude', '.github'].map((d) => `${d}/skills/sw-plain/SKILL.md`));
  assert.ok(!fs.existsSync(path.join(root, '.claude/skills/sw-plain')));
  assert.ok(fs.existsSync(path.join(root, '.claude/skills')), 'the skills dir itself survives');
  assert.deepEqual(lockOf(root).dirs, ['.claude', '.claude/skills', '.claude/skills/sw-setup', '.claude/agents']);
});

test('a stray file of unknown origin blocks apply and goes only with --force', () => {
  const root = mkRoot();
  apply(C(root), W);
  write(root, '.claude/skills/sw-setup/reference/notes-from-somewhere.md', 'not ours\n');
  write(root, '.claude/agents/sw-old-agent.md', '---\nname: sw-old-agent\n---\n');
  assert.deepEqual(status(C(root), W).orphans.strays, ['.claude/agents/sw-old-agent.md', '.claude/skills/sw-setup/reference/notes-from-somewhere.md']);
  const blocked = apply(C(root), W);
  assert.equal(blocked.code, EXIT_DIFF);
  assert.equal(blocked.result.strays.length, 2);
  assert.ok(fs.existsSync(path.join(root, '.claude/agents/sw-old-agent.md')), 'nothing deleted');
  const forced = apply(C(root), W, { force: true });
  assert.equal(forced.code, EXIT_OK);
  assert.ok(!fs.existsSync(path.join(root, '.claude/agents/sw-old-agent.md')));
  assert.ok(!fs.existsSync(path.join(root, '.claude/skills/sw-setup/reference/notes-from-somewhere.md')));
  assert.ok(fs.existsSync(path.join(root, '.claude/skills/sw-setup/reference/rows.md')), 'shipped sibling kept');
});

test('a KB registration under an old name is removed from .mcp.json and the lock; user servers stay', () => {
  const root = mkRoot();
  apply(C(root), W);
  const mcp = JSON.parse(read(root, '.mcp.json'));
  mcp.mcpServers.OldKb = { type: 'stdio', command: 'node', args: [path.join(U(root), KB, 'dist/server.js')] };
  mcp.mcpServers.NpxKb = { type: 'stdio', command: 'npx', args: ['-y', `${W.units.kb.package}@0.0.1`] };
  mcp.mcpServers.mine = { type: 'stdio', command: 'npx', args: ['-y', 'some-other-server@latest'] };
  write(root, '.mcp.json', JSON.stringify(mcp, null, 2));
  const lock = lockOf(root);
  lock.json_pointers = [{ file: '.mcp.json', pointer: '/mcpServers/OldKb', hash: 'x' }, { file: '.mcp.json', pointer: '/mcpServers/playwright', hash: 'y' }];
  write(root, W.units.harness.lock, JSON.stringify(lock));
  assert.deepEqual(status(C(root), W).orphans.pruned, ['.mcp.json#NpxKb', '.mcp.json#OldKb']);
  const r = apply(C(root), W);
  assert.equal(r.code, EXIT_OK);
  const after = JSON.parse(read(root, '.mcp.json')).mcpServers;
  assert.deepEqual(Object.keys(after).sort(), [W.units.kb.mcp.name, 'mine', 'playwright']);
  assert.deepEqual(lockOf(root).json_pointers.map((p) => p.pointer), ['/mcpServers/playwright']);
});

test('apply copies the fixtures into specs/ on every run, replaces older copies and keeps files a skill wrote; dry run writes nothing', () => {
  const root = mkRoot();
  const dry = apply(C(root), W, { dryRun: true });
  assert.deepEqual(dry.result.fixtures, ['specs/0001-fixture.md', 'specs/rfp-0001-fixture.xlsx']);
  assert.ok(!fs.existsSync(path.join(root, 'specs')), 'dry run copies nothing');

  const first = apply(C(root), W);
  assert.equal(first.code, EXIT_OK);
  assert.deepEqual(first.result.fixtures, ['specs/0001-fixture.md', 'specs/rfp-0001-fixture.xlsx']);
  assert.equal(read(root, 'specs/rfp-0001-fixture.xlsx'), 'xlsx-v2');

  write(root, 'specs/rfp-0001-fixture.xlsx', 'old copy');
  write(root, 'specs/rfp-0001-fixture-analysis.md', 'written by a skill');
  write(root, 'var/.sw-agentic-harness/sw-tender-discovery-tool/x/import-map.json', '{}');
  const second = apply(C(root), W);
  assert.equal(second.code, EXIT_OK);
  assert.equal(read(root, 'specs/rfp-0001-fixture.xlsx'), 'xlsx-v2', 'older fixture copy replaced');
  assert.equal(read(root, 'specs/rfp-0001-fixture-analysis.md'), 'written by a skill');
  assert.ok(fs.existsSync(path.join(root, 'var/.sw-agentic-harness/sw-tender-discovery-tool/x/import-map.json')));
});
