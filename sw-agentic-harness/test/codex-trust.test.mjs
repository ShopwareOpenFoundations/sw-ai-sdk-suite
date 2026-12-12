// Read-only Codex project-trust notice: `status --json` `codex_trust`.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { codexTrusts } from '../lib/codex-trust.mjs';
import { cleanup, hostRepo, parse, run } from './helpers.mjs';

function codexHome(toml) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-codex-home-'));
  if (toml !== null) writeFileSync(join(dir, 'config.toml'), toml);
  return dir;
}
const entry = (p, level = 'trusted') => `[projects."${p.replace(/\\/g, '\\\\')}"]\ntrust_level = "${level}"\n`;

test('trusted project: true', () => {
  const root = hostRepo({ dirs: ['.codex'] }); const home = codexHome(entry(root));
  try { assert.equal(codexTrusts(root, { CODEX_HOME: home }), true); } finally { cleanup(root); rmSync(home, { recursive: true }); }
});

test('untrusted entry, other project, and trust in another table: false', () => {
  const root = hostRepo({ dirs: ['.codex'] });
  const home = codexHome(`${entry(root, 'untrusted')}${entry('/elsewhere')}[projects."${root}"]\n[other]\ntrust_level = "trusted"\n`);
  try { assert.equal(codexTrusts(root, { CODEX_HOME: home }), false); } finally { cleanup(root); rmSync(home, { recursive: true }); }
});

test('absent config: false, no error', () => {
  const root = hostRepo({ dirs: ['.codex'] }); const home = codexHome(null);
  try { assert.equal(codexTrusts(root, { CODEX_HOME: home }), false); } finally { cleanup(root); rmSync(home, { recursive: true }); }
});

test('symlinked root resolves on both sides', () => {
  const real = hostRepo({ dirs: ['.codex'] });
  const link = join(mkdtempSync(join(tmpdir(), 'sw-codex-link-')), 'proj');
  symlinkSync(real, link);
  const home = codexHome(entry(realpathSync(real)));
  const home2 = codexHome(entry(link));
  try {
    assert.equal(codexTrusts(link, { CODEX_HOME: home }), true);
    assert.equal(codexTrusts(real, { CODEX_HOME: home2 }), true);
  } finally { cleanup(real); rmSync(home, { recursive: true }); rmSync(home2, { recursive: true }); }
});

test('status: row data only for a Codex target; Claude-only gets null', () => {
  const root = hostRepo({ dirs: ['.claude', '.codex'] }); const home = codexHome(entry(root));
  const env = { ...process.env, CODEX_HOME: home };
  try {
    const codex = parse(run(['status', '--agent', 'codex', '--root', root], { env }));
    assert.deepEqual(codex.codex_trust, { trusted: true });
    const claude = parse(run(['status', '--agent', 'claude-code', '--root', root], { env }));
    assert.equal(claude.codex_trust, null);
  } finally { cleanup(root); rmSync(home, { recursive: true }); }
});
