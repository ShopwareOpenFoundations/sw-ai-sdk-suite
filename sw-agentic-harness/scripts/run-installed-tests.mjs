#!/usr/bin/env node
// `npm run test:installed [-- <project folder>]`: the Tender Discovery Tool's tests on the real
// sample workbook, run against an installed Shopware project (default: `shopware-project/` at the
// repository root, or $SW_PROJECT). They drive the tool through the command of the project's
// installed `sw-discover-tender` skill and read the workbook from the project's `specs/`.
// Not part of `npm test`, and CI does not run it. Developer tooling, never shipped.
//
// Prepare the project with `scripts/init-shopware-project.sh`, or refresh an existing one with
// the `ah-rewire` skill (`--target <folder>`).

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = 'sw-tender-discovery-tool/test-installed';
const project = process.argv[2] ? resolve(process.argv[2]) : process.env.SW_PROJECT;

const files = readdirSync(join(ROOT, DIR)).filter((f) => f.endsWith('.test.mjs')).map((f) => `${DIR}/${f}`);
// One file at a time: all of them work in the same project and on the same tender.
const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, ...(project ? { SW_PROJECT: project } : {}) },
});
process.exit(run.status ?? 1);
