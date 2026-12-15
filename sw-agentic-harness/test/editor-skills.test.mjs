// The two editor skills ship with the harness and are written with the rest.
// Their source carries this package's own name and exact version, written
// literally; every host's installed copy is the same text.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PKG_NAME, PKG_VERSION } from '../lib/content.mjs';
import { SKILL_DIR } from '../lib/hosts.mjs';
import {
  ALL_AGENT_FLAGS, ALL_MARKERS, cleanup, hostRepo, parse, run,
} from './helpers.mjs';

const EDITORS = ['sw-specs-editor', 'sw-tender-discovery-tool'];
const PACKAGE_SPEC = `${PKG_NAME}@${PKG_VERSION}`;
const RETIRED_PLACEHOLDER = '{{HARNESS_PACKAGE}}';

function allFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
    ? allFiles(join(dir, e.name))
    : [join(dir, e.name)]));
}

test('the pin is the package spec: name and exact version from package.json', () => {
  assert.match(PKG_VERSION, /^\d+\.\d+\.\d+/);
  assert.equal(PACKAGE_SPEC, '@shopware-ag/sw-agentic-harness@' + PKG_VERSION);
});

// Cursor reads `.claude/skills` when Claude Code is installed, so each host is
// installed alone to prove its own copy.
const MARKER = { 'claude-code': '.claude', codex: '.codex', copilot: '.github/agents', cursor: '.cursor' };

for (const [host, dir] of Object.entries(SKILL_DIR)) {
  test(`${host} gets both editor skills, with the exact version`, () => {
    const root = hostRepo({ dirs: [MARKER[host]] });
    try {
      const body = parse(run(['apply', '--yes', '--agent', host, '--root', root]));
      assert.equal(body.summary.failed, 0);
      for (const editor of EDITORS) {
        const text = readFileSync(join(root, ...dir.split('/'), editor, 'SKILL.md'), 'utf8');
        assert.ok(Buffer.byteLength(text) <= 8192, `${editor} installed SKILL.md is over the Codex cap`);
        assert.ok(text.includes(`npx -y ${PACKAGE_SPEC} ${editor} guide`), `${editor} guide call is not versioned`);
        assert.ok(text.includes(`Bash(npx -y ${PACKAGE_SPEC} ${editor} *)`), `${editor} permission line is not versioned`);
      }
    } finally { cleanup(root); }
  });
}

test('no installed file carries the retired placeholder or calls an editor with @latest or without a version', () => {
  const root = hostRepo({ dirs: ALL_MARKERS });
  try {
    parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    const offenders = [];
    for (const file of allFiles(root)) {
      const text = readFileSync(file, 'utf8');
      if (text.includes(RETIRED_PLACEHOLDER)) offenders.push(`${file}: placeholder left`);
      text.split('\n').forEach((line, i) => {
        for (const editor of EDITORS) {
          if (!new RegExp(`npx[^\\n]*${editor}\\b`).test(line)) continue;
          if (!line.includes(`npx -y ${PACKAGE_SPEC} ${editor}`)) offenders.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
        }
      });
    }
    assert.deepEqual(offenders, []);
  } finally { cleanup(root); }
});

test('the agent copies carry no placeholder either', () => {
  // The Codex and Copilot adapters are generated from agents/*.md and copied as text.
  const root = hostRepo({ dirs: ALL_MARKERS });
  try {
    parse(run(['apply', '--yes', ...ALL_AGENT_FLAGS, '--root', root]));
    for (const file of allFiles(join(root, '.codex', 'agents'))) {
      assert.ok(!readFileSync(file, 'utf8').includes(RETIRED_PLACEHOLDER), file);
    }
  } finally { cleanup(root); }
});
