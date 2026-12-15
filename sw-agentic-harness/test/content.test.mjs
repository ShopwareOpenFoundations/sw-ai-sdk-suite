// Inventory integrity. This is the suite that catches "we said 11 skills and
// shipped 6", and the version agreement across the four manifests.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { CONTENT_VERSION, PKG_ROOT, PKG_VERSION, SUPPORTED_CONTENT, agents, shippedBytes, skills } from '../lib/content.mjs';
import { walk } from '../lib/fsx.mjs';
import { splitFrontmatter, parseFrontmatter } from '../scripts/frontmatter.mjs';

// Codex's effective skill-body cap. A hard gate rather than an aspiration:
// one skill body, sized for the smallest host.
const CODEX_SKILL_CAP = 8192;
const COPILOT_PROMPT_CAP = 30000;

test('every skill directory is in the inventory, and nothing else is', () => {
  const onDisk = readdirSync(join(PKG_ROOT, 'skills'))
    .filter((f) => statSync(join(PKG_ROOT, 'skills', f)).isDirectory()).sort();
  assert.deepEqual(skills().map((s) => s.name), onDisk);
  assert.ok(onDisk.length >= 10, `expected at least 10 skills, found ${onDisk.length}`);
});

test('every skill has a SKILL.md within the Codex budget', () => {
  for (const skill of skills()) {
    assert.ok(skill.files.includes('SKILL.md'), `${skill.name} has no SKILL.md`);
    const bytes = shippedBytes(`${skill.root}/SKILL.md`).length;
    assert.ok(bytes <= CODEX_SKILL_CAP,
      `${skill.name}/SKILL.md is ${bytes} bytes, over the ${CODEX_SKILL_CAP}-byte Codex cap`);
  }
});

test('every agent has all three host adapters, and there are no orphans', () => {
  const list = agents();
  assert.equal(list.length, 8);
  for (const agent of list) {
    for (const key of ['claude', 'codex', 'copilot']) {
      assert.ok(statSync(join(PKG_ROOT, agent[key])).size > 0, `missing ${agent[key]}`);
    }
  }
  const names = new Set(list.map((a) => a.name));
  for (const [dir, ext] of [['adapters/codex', '.toml'], ['adapters/copilot', '.agent.md']]) {
    for (const file of readdirSync(join(PKG_ROOT, dir))) {
      const name = file.replace(ext, '');
      assert.ok(names.has(name), `orphan adapter with no source agent: ${dir}/${file}`);
    }
  }
});

test('no Copilot adapter exceeds the prompt cap', () => {
  for (const agent of agents()) {
    const bytes = statSync(join(PKG_ROOT, agent.copilot)).size;
    assert.ok(bytes < COPILOT_PROMPT_CAP, `${agent.copilot} is ${bytes} chars`);
  }
});

test('no skill or agent carries a Claude-only construct', () => {
  const banned = [/\$\{CLAUDE_SKILL_DIR\}/, /\$ARGUMENTS/, /SendMessage/, /subagent_type/, /\.claude\//];
  const offenders = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = join(dir, entry.name);
      if (entry.isDirectory()) { visit(child); continue; }
      if (!entry.name.endsWith('.md')) continue;
      const text = readFileSync(child, 'utf8');
      for (const pattern of banned) {
        if (pattern.test(text)) offenders.push(`${child}: ${pattern}`);
      }
    }
  };
  visit(join(PKG_ROOT, 'skills'));
  visit(join(PKG_ROOT, 'agents'));
  assert.deepEqual(offenders, []);
});

test('no shipped file leaks internal/producer-side vocabulary', () => {
  // Every shipped file is whatever `package.json`'s `files` allow-list
  // resolves to on disk — not just skills/agents — because the leak this
  // guards against (an internal packaging-unit ID, an internal repo or
  // skill name) can land in any file a consumer's npm install pulls down.
  //
  // Patterns are anchored so they cannot catch the harness's own product
  // vocabulary: `\b…\b` word boundaries mean `U-1`..`U-6` never match inside
  // `AC-1`, `FR-1`, `D-1`, `M-1`, `C-3` (different letter) or a `-n`
  // template placeholder (no digit), and never match the prose phrases
  // "unit tests" / "packaging unit" (no trailing `-<digit>` at all). The
  // internal skill names are matched as whole tokens, not substrings, so
  // they cannot false-positive on an unrelated compound name.
  const patterns = [
    { name: 'packaging unit ID', re: /\bU-[1-6]\b/ },
    { name: 'ah-prd / AH PRD', re: /\bah[- ]prd\b/i },
    { name: 'sw-boilerplate67-ah', re: /sw-boilerplate67-ah/ },
    { name: 'kb-factory-', re: /kb-factory-/ },
    { name: 'producer-manual', re: /producer-manual/i },
    { name: 'ah-developer', re: /\bah-developer\b/ },
    { name: 'ah-pr-review', re: /\bah-pr-review\b/ },
    { name: 'ah-prefer-sub-agents', re: /\bah-prefer-sub-agents\b/ },
  ];

  const pkg = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8'));
  const shipped = [];
  for (const entry of pkg.files) {
    const abs = join(PKG_ROOT, entry);
    if (entry.endsWith('/')) {
      if (!existsSync(abs)) continue;
      for (const rel of walk(abs)) shipped.push(join(abs, rel));
    } else if (existsSync(abs)) {
      shipped.push(abs);
    }
  }

  const offenders = [];
  for (const file of shipped) {
    let text;
    try { text = readFileSync(file, 'utf8'); } catch { continue; } // skip binaries
    text.split('\n').forEach((line, i) => {
      for (const { re } of patterns) {
        const m = re.exec(line);
        if (m) offenders.push(`${file}:${i + 1} — ${m[0]}`);
      }
    });
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('AskUserQuestion is never named as the only way to ask', () => {
  const offenders = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = join(dir, entry.name);
      if (entry.isDirectory()) { visit(child); continue; }
      if (!entry.name.endsWith('.md')) continue;
      readFileSync(child, 'utf8').split('\n').forEach((line, i) => {
        if (!line.includes('AskUserQuestion')) return;
        if (line.startsWith('allowed-tools:')) return;      // frontmatter is legitimate
        if (line.includes('request_user_input')) return;     // names both hosts
        offenders.push(`${child}:${i + 1}`);
      });
    }
  };
  visit(join(PKG_ROOT, 'skills'));
  visit(join(PKG_ROOT, 'agents'));
  assert.deepEqual(offenders, []);
});

test('the version agrees across every manifest', () => {
  const read = (p) => JSON.parse(readFileSync(join(PKG_ROOT, p), 'utf8'));
  assert.equal(read('plugin.json').version, PKG_VERSION);
  assert.equal(read('.claude-plugin/plugin.json').version, PKG_VERSION);
  const market = JSON.parse(readFileSync(join(PKG_ROOT, '..', '.claude-plugin', 'marketplace.json'), 'utf8'));
  assert.equal(market.plugins[0].name, read('plugin.json').name);
  assert.equal(market.plugins[0].source, './' + basename(PKG_ROOT));
});

const NAMES_PARAGRAPH = '> **Names.** Sub-agents and skills are named here without a prefix. When the host lists them with a plugin prefix (`<plugin>:<name>`), call the listed name. Name not found → retry once with the listed name that ends in `:<name>`.';

test('every SKILL.md carries the Names paragraph directly under its title', () => {
  for (const skill of skills()) {
    const lines = readFileSync(join(PKG_ROOT, skill.root, 'SKILL.md'), 'utf8').split('\n');
    const title = lines.findIndex((l) => l === `# ${skill.name}`);
    assert.ok(title > 0, `${skill.name}: no "# ${skill.name}" title`);
    assert.equal(lines[title + 1], '', `${skill.name}: blank line after the title expected`);
    assert.equal(lines[title + 2], NAMES_PARAGRAPH, `${skill.name}: the Names paragraph is not directly under the title`);
  }
});

test('every skill but sw-setup stops without the lock and names sw-setup', () => {
  for (const skill of skills().filter((s) => s.name !== 'sw-setup')) {
    const text = readFileSync(join(PKG_ROOT, skill.root, 'SKILL.md'), 'utf8');
    assert.match(text, /Started in a folder without `\.agents\/sw-agentic-harness\.lock`, stop with one message naming `sw-setup`\./,
      `${skill.name}: no lock stop line`);
  }
});

test('the marketplace version and the plugin switch agree with the package', () => {
  const market = JSON.parse(readFileSync(join(PKG_ROOT, '..', '.claude-plugin', 'marketplace.json'), 'utf8'));
  const plugin = JSON.parse(readFileSync(join(PKG_ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(market.metadata.version, PKG_VERSION);
  assert.equal(market.owner.name, 'shopware AG');
  assert.equal(plugin.author.name, 'shopware AG');
  assert.equal(JSON.parse(readFileSync(join(PKG_ROOT, 'plugin.json'), 'utf8')).author.name, 'shopware AG');
  assert.equal(market.plugins[0].description, plugin.description);
  assert.equal(plugin.icon, './assets/icon.png');
  assert.ok(existsSync(join(PKG_ROOT, 'assets', 'icon.png')), 'the icon is missing');
});

test('the plugin switch names <plugin>@<marketplace>', (t) => {
  const market = JSON.parse(readFileSync(join(PKG_ROOT, '..', '.claude-plugin', 'marketplace.json'), 'utf8'));
  const plugin = JSON.parse(readFileSync(join(PKG_ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  const settings = JSON.parse(readFileSync(join(PKG_ROOT, 'project', 'config', 'claude-settings.json'), 'utf8'));
  if (settings.pluginSwitch === undefined) {
    t.skip('project/config/claude-settings.json has no pluginSwitch key yet (the installer change adds it)');
    return;
  }
  const key = `${plugin.name}@${market.name}`;
  assert.ok(JSON.stringify(settings.pluginSwitch).includes(key), `pluginSwitch does not name ${key}`);
});

test('the package holds no mcp.json or .mcp.json; the installer writes the MCP entries', () => {
  assert.equal(existsSync(join(PKG_ROOT, 'mcp.json')), false);
  assert.equal(existsSync(join(PKG_ROOT, '.mcp.json')), false);
  const files = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')).files;
  assert.ok(!files.includes('mcp.json') && !files.includes('.mcp.json'));
  const servers = JSON.parse(readFileSync(join(PKG_ROOT, 'project', 'config', 'mcp-servers.json'), 'utf8')).servers;
  assert.deepEqual(servers.map((s) => s.name), ['playwright', 'ShopwareDevKnowledgeBase']);
  const kb = servers.find((s) => s.name === 'ShopwareDevKnowledgeBase');
  assert.match(kb.package, /^@shopware-ag\/sw-dev-knowledge-base-mcp@\d+\.\d+\.\d+$/);
  assert.ok(kb.args.includes(kb.package));
});

test('the root manifest carries no dead vendor extension', () => {
  const root = JSON.parse(readFileSync(join(PKG_ROOT, 'plugin.json'), 'utf8'));
  // No Codex manifest struct has an `agents` field, so declaring one is a no-op.
  assert.equal(root.extensions?.['com.openai.codex'], undefined);
});

test('the package declares no runtime dependencies and no install hooks', () => {
  const pkg = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined, 'no runtime dependencies');
  for (const hook of ['postinstall', 'prepare', 'prepack', 'preinstall', 'install']) {
    assert.equal(pkg.scripts?.[hook], undefined, `${hook} must not fire on a registry install`);
  }
  assert.equal(pkg.publishConfig.access, 'public');
  assert.equal(pkg.type, 'module');
});

test('the content version is one we support', () => {
  assert.ok(SUPPORTED_CONTENT.includes(CONTENT_VERSION));
});

// Codex truncates a skill description past 1024 characters and warns at start-up.
const CODEX_DESCRIPTION_CAP = 1024;

test('every skill description fits the Codex description cap', () => {
  for (const skill of skills()) {
    const raw = readFileSync(join(PKG_ROOT, skill.root, 'SKILL.md'), 'utf8');
    const { frontmatter } = splitFrontmatter(raw, skill.name);
    const { description } = parseFrontmatter(frontmatter, skill.name);
    assert.ok(description.length <= CODEX_DESCRIPTION_CAP,
      `${skill.name} description is ${description.length} chars, over the ${CODEX_DESCRIPTION_CAP}-char Codex cap`);
  }
});
