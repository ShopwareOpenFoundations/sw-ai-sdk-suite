#!/usr/bin/env node
// Asserts the published tarball carries exactly what the `files` allow-list
// says it does — no stray test fixture, no scratch file, nothing missing.
//
//   node scripts/check-pack.mjs

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));

const listed = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8' }),
)[0].files.map((f) => f.path).sort();

// npm always includes these regardless of `files`.
const ALWAYS = new Set(['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md']);

const allowed = pkg.files.filter((f) => f.endsWith('/'));
const allowedFiles = new Set(pkg.files.filter((f) => !f.endsWith('/')));

const strays = listed.filter((path) => {
  if (ALWAYS.has(path) || allowedFiles.has(path)) return false;
  return !allowed.some((dir) => path.startsWith(dir));
});

if (strays.length) {
  console.error('files outside the allow-list would be published:');
  for (const path of strays) console.error(`  ${path}`);
  process.exit(1);
}

// And the reverse: every declared directory must actually contribute something.
const empty = allowed.filter((dir) => !listed.some((path) => path.startsWith(dir)));
if (empty.length) {
  console.error('declared in `files` but nothing was packed:');
  for (const dir of empty) console.error(`  ${dir}`);
  process.exit(1);
}

// What the package is useless without must be in the tarball, and what must
// never ship must not be. The allow-list above covers the rest.
const required = [
  'lib/cli.mjs', 'plugin.json', 'THIRD-PARTY-NOTICES.md',
  'skills/sw-specs-editor/SKILL.md', 'skills/sw-tender-discovery-tool/SKILL.md',
  'sw-specs-editor/bin/cli.mjs', 'sw-specs-editor/lib/server.mjs', 'sw-specs-editor/page/index.html',
  'sw-tender-discovery-tool/bin/cli.mjs', 'sw-tender-discovery-tool/lib/server.mjs', 'sw-tender-discovery-tool/page/index.html',
  'third-party/marked/marked.min.js', 'third-party/marked/LICENSE-marked.txt',
];
const missing = required.filter((path) => !listed.includes(path));
if (missing.length) {
  console.error('missing from the tarball:');
  for (const path of missing) console.error(`  ${path}`);
  process.exit(1);
}
const leaked = listed.filter((path) => /(^|\/)(test|scripts)\//.test(path) || /^bin\//.test(path) || /(^|\/)marked\.min\.js$/.test(path) && path !== 'third-party/marked/marked.min.js'
  || /^sw-[a-z-]+\/(package\.json|skills\/)/.test(path));
if (leaked.length) {
  console.error('must not ship:');
  for (const path of leaked) console.error(`  ${path}`);
  process.exit(1);
}

// Nothing may run on a consumer's machine at install time.
for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepack']) {
  if (pkg.scripts?.[hook]) {
    console.error(`package.json declares a ${hook} script; it would run on a registry install`);
    process.exit(1);
  }
}

console.log(`tarball ok — ${listed.length} files, all within the allow-list`);
