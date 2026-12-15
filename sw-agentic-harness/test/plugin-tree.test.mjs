// The directory the Claude Code marketplace serves is this package folder. What a plugin
// directory checks must hold for the tree itself: exact pins, no placeholder, no MCP file,
// no top-level bin/, a hook registration that matches its generator.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PKG_ROOT } from '../lib/content.mjs';

const PLUGIN_DIRS = ['skills', 'agents', 'hooks', '.claude-plugin'];

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const child = join(dir, e.name);
    return e.isDirectory() ? filesUnder(child) : [child];
  });
}

const pluginFiles = () => [
  ...PLUGIN_DIRS.filter((d) => existsSync(join(PKG_ROOT, d))).flatMap((d) => filesUnder(join(PKG_ROOT, d))),
  join(PKG_ROOT, 'project', 'entry', 'router.md'),
];

test('the plugin tree has no @latest and no {{HARNESS_PACKAGE}}', () => {
  const offenders = [];
  for (const file of pluginFiles()) {
    const text = readFileSync(file, 'utf8');
    for (const needle of ['@latest', '{{HARNESS_PACKAGE}}']) {
      if (text.includes(needle)) offenders.push(`${file.replace(PKG_ROOT + '/', '')}: ${needle}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('the plugin ships no MCP server: no .mcp.json at the root, no mcpServers in a manifest or hook file', () => {
  assert.equal(existsSync(join(PKG_ROOT, '.mcp.json')), false);
  assert.equal(existsSync(join(PKG_ROOT, '.claude-plugin', '.mcp.json')), false);
  for (const file of ['.claude-plugin/plugin.json', 'plugin.json', 'hooks/hooks.json']) {
    assert.doesNotMatch(readFileSync(join(PKG_ROOT, file), 'utf8'), /mcpServers/, file);
  }
});

test('the package folder has no top-level bin/ directory (claude.ai rejects such a plugin)', () => {
  const bin = join(PKG_ROOT, 'bin');
  assert.equal(existsSync(bin) && statSync(bin).isDirectory(), false, 'move the installer CLI to lib/');
});

test('hooks/hooks.json is what the generator writes', () => {
  execFileSync(process.execPath, [join(PKG_ROOT, 'scripts', 'gen-routing.mjs'), '--check'], { cwd: PKG_ROOT, stdio: 'pipe' });
  const registered = JSON.parse(readFileSync(join(PKG_ROOT, 'hooks', 'hooks.json'), 'utf8'));
  assert.equal(registered.hooks.SubagentStart[0].hooks[0].command.includes('--require-lock'), true);
});
