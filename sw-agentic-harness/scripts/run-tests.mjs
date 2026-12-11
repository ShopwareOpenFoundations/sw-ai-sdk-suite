#!/usr/bin/env node
// Runs the three test sets of this package one after the other: the harness,
// the Specs Editor and the Tender Discovery Tool. Sequential on purpose — the
// editors' suites open local servers and watch files, and one set at a time
// keeps them from competing for ports and watchers.

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SETS = {
  harness: ['test', 'scripts'],
  'sw-specs-editor': ['sw-specs-editor/test'],
  'sw-tender-discovery-tool': ['sw-tender-discovery-tool/test'],
};
// `node scripts/run-tests.mjs [harness|sw-specs-editor|sw-tender-discovery-tool ...]`; no argument runs all three.
const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !SETS[name]);
if (unknown.length) {
  console.error(`unknown test set: ${unknown.join(', ')} (expected ${Object.keys(SETS).join(', ')})`);
  process.exit(2);
}

let failed = false;
for (const name of wanted.length ? wanted : Object.keys(SETS)) {
  const dirs = SETS[name];
  const files = dirs.flatMap((dir) => readdirSync(join(ROOT, dir))
    .filter((f) => f.endsWith('.test.mjs'))
    .map((f) => `${dir}/${f}`));
  const run = spawnSync(process.execPath, ['--test', ...files], { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
