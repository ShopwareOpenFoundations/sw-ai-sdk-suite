// The editor CLIs ship inside this package. A skill calls one as
// `npx -y {{HARNESS_PACKAGE}} <editor> <command>`: the installer writes its own
// name and exact version over the placeholder, so the skill text and the
// program it runs are the same version. A bare binary name only resolves on a
// machine where someone ran `npm link`; `@latest` or a hand-written version in
// a source file would let the two drift apart again.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PACKAGE_PLACEHOLDER, PKG_ROOT } from '../lib/content.mjs';

const EDITORS = ['sw-specs-editor', 'sw-tender-discovery-tool'];

// Every subcommand either editor CLI accepts. A bin name followed by one of
// these is an invocation; anything else is prose or a skill name.
const SUBCOMMANDS = [
  'start', 'status', 'stop', 'poll', 'emit', 'batch', 'diagram', 'migrate',
  'guide', 'import', 'export', '--help',
].join('|');

function markdownFiles(dir) {
  const out = [];
  const visit = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const child = join(d, entry.name);
      if (entry.isDirectory()) visit(child);
      else if (entry.name.endsWith('.md')) out.push(child);
    }
  };
  visit(dir);
  return out;
}

const sourceLines = () => markdownFiles(join(PKG_ROOT, 'skills')).flatMap((file) => readFileSync(file, 'utf8')
  .split('\n').map((line, i) => ({ where: `${file.replace(PKG_ROOT + '/', '')}:${i + 1}`, line })));

test('no skill invokes an editor CLI as a bare binary', () => {
  const offenders = [];
  for (const { where, line } of sourceLines()) {
    for (const bin of EDITORS) {
      // An invocation is the bin name followed by a subcommand, on a line that carries the placeholder form.
      const invocation = new RegExp(`(^|[^/@\\w-])${bin}\\s+(${SUBCOMMANDS})\\b`);
      if (!invocation.test(line)) continue;
      if (line.includes(`npx -y ${PACKAGE_PLACEHOLDER} ${bin}`)) continue;
      offenders.push(`${where}  ${line.trim().slice(0, 100)}`);
    }
  }
  assert.deepEqual(offenders, [], `bare editor-CLI invocations found:\n${offenders.join('\n')}`);
});

test('no source file names an editor npm package or pins an editor version', () => {
  const offenders = [];
  for (const { where, line } of sourceLines()) {
    if (/@shopware-ag\/sw-(specs-editor|tender-discovery-tool)/.test(line)
      || /@shopware-ag\/sw-(specs-editor|tender-discovery-tool)/.test(line)
      || /sw-(specs-editor|tender-discovery-tool)@/.test(line)) {
      offenders.push(`${where}  ${line.trim().slice(0, 100)}`);
    }
  }
  assert.deepEqual(offenders, [], `editor package names or versions in skill sources:\n${offenders.join('\n')}`);
});

test('the allowed-tools lines permit the placeholder npx form', () => {
  const expectations = {
    'sw-design-requirements': 'sw-specs-editor',
    'sw-design-solution': 'sw-specs-editor',
    'sw-specs-editor': 'sw-specs-editor',
    'sw-discover-tender': 'sw-tender-discovery-tool',
    'sw-tender-discovery-tool': 'sw-tender-discovery-tool',
  };
  for (const [skill, editor] of Object.entries(expectations)) {
    const text = readFileSync(join(PKG_ROOT, 'skills', skill, 'SKILL.md'), 'utf8');
    const line = text.split('\n').find((l) => l.startsWith('allowed-tools:'));
    assert.ok(line, `${skill}: no allowed-tools line`);
    assert.doesNotMatch(line, new RegExp(`Bash\\((sw-specs-editor|sw-tender-discovery-tool) `),
      `${skill}: allowed-tools still permits a bare editor CLI`);
    assert.ok(line.includes(`Bash(npx -y ${PACKAGE_PLACEHOLDER} ${editor} *)`),
      `${skill}: allowed-tools does not permit the npx form for ${editor}`);
  }
});

test('each --editor entry point stops when the editor skill is absent', () => {
  // A host whose install predates the editor skills, or lost them, must be
  // told so - never quietly given something else.
  for (const skill of ['sw-design-requirements', 'sw-design-solution', 'sw-discover-tender']) {
    const dir = join(PKG_ROOT, 'skills', skill);
    const text = markdownFiles(dir).map((f) => readFileSync(f, 'utf8')).join('\n');
    assert.match(text, /not installed/i, `${skill}: never says the editor may be absent`);
    assert.match(text, /sw-setup/, `${skill}: does not point at sw-setup as the fix`);
    assert.match(text, /(stop|do not fall back)/i,
      `${skill}: does not stop - a silent fallback to the terminal flow is the bug`);
  }
});
