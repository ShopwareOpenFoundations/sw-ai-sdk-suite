// Every `npx` call of this package that a skill makes carries the exact version
// of this package, written literally. A bare name can resolve to a stale copy
// in the npx cache, `@latest` is refused by plugin directories, and a version
// that differs from package.json means the skill and the CLI it runs drifted.
// The README is exempt: its `@latest` install lines are typed by a person.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PKG_NAME, PKG_ROOT, PKG_VERSION } from '../lib/content.mjs';

const SPEC = `${PKG_NAME}@${PKG_VERSION}`;
// The one non-literal version: the update fix of sw-setup names the version `npm view` returned.
const UPDATE_LINE = /npx -y @shopware-ag\/sw-agentic-harness@<available> install --json/;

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

const rel = (file) => file.replace(PKG_ROOT + '/', '');
const skillFiles = () => markdownFiles(join(PKG_ROOT, 'skills'));

test('the router names no npx call of this package: a version baked into an entry file outlives every upgrade', () => {
  const text = readFileSync(join(PKG_ROOT, 'project', 'entry', 'router.md'), 'utf8');
  assert.doesNotMatch(text, /npx[^\n]*@shopware-ag\/sw-agentic-harness/);
  assert.doesNotMatch(text, /@latest/);
});

test('every npx invocation of this package in a skill is pinned to the exact package.json version', () => {
  const escaped = PKG_NAME.replace(/[/@]/g, '\\$&');
  // The bin form (`npx -y <pkg> ...`) and the permission-grant form (`Bash(npx -y <pkg> ...)`).
  const invocation = new RegExp(`npx[^\\n]*?${escaped}(@\\S+)?`, 'g');
  const offenders = [];
  for (const file of skillFiles()) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (UPDATE_LINE.test(line)) return;
      for (const match of line.matchAll(invocation)) {
        if (match[1] === `@${PKG_VERSION}`) continue;
        offenders.push(`${rel(file)}:${i + 1}  ${line.trim().slice(0, 100)}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `npx invocations of ${PKG_NAME} not pinned to ${PKG_VERSION}:\n${offenders.join('\n')}`);
});

test('lib/guide.mjs names @latest as the upgrade path, without repinning RUN', () => {
  // The guide describes the CLI that is actually running; its upgrade hint is a line a person types.
  const text = readFileSync(join(PKG_ROOT, 'lib', 'guide.mjs'), 'utf8');
  assert.match(text, /\$\{PKG_NAME\}@latest install/,
    'guide.mjs does not tell the reader how to reach the newest published version');
  assert.match(text, /RUN = `npx -y \$\{PKG_NAME\}@\$\{PKG_VERSION\}`/,
    'guide.mjs RUN constant changed shape — it must keep interpolating the running CLI\'s own version');
});

test('every npx invocation of a sibling ecosystem package in a skill carries an exact version', () => {
  const ecosystem = /npx[^\n]*?(@shopware-ag\/[a-z0-9-]+)(@[A-Za-z0-9.-]+)?/g;
  const offenders = [];
  for (const file of skillFiles()) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (UPDATE_LINE.test(line)) return;
      for (const match of line.matchAll(ecosystem)) {
        if (/^@\d+\.\d+\.\d+$/.test(match[2] ?? '')) continue;
        offenders.push(`${rel(file)}:${i + 1}  ${line.trim().slice(0, 120)}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `ecosystem npx invocations without an exact version:\n${offenders.join('\n')}`);
});

// The `allowed-tools:` line is a permission grant, matched literally by the
// host: a grant for one version DENIES a call to another, silently.
test('every Bash(npx ...) grant in a skill\'s allowed-tools is exact-pinned', () => {
  const offenders = [];
  for (const file of skillFiles()) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.startsWith('allowed-tools:')) continue;
      for (const grant of line.matchAll(/Bash\(npx[^)]*\)/g)) {
        if (!grant[0].includes(`npx -y ${SPEC} `)) offenders.push(`${rel(file)}  ${grant[0]}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `allowed-tools npx grants not pinned to ${SPEC}:\n${offenders.join('\n')}`);
});

test('sw-setup drives the CLI through the pin and never grants the update command', () => {
  const dir = join(PKG_ROOT, 'skills', 'sw-setup');
  const setup = readFileSync(join(dir, 'SKILL.md'), 'utf8');
  assert.ok(setup.includes(`npx -y ${SPEC} status --json`), 'sw-setup does not call status through the pin');
  const grants = setup.split('\n').find((l) => l.startsWith('allowed-tools:'));
  assert.ok(!grants.includes('<available>'), 'the update command is not pre-granted: the user\'s yes is the consent');
  const rows = readFileSync(join(dir, 'reference', 'rows.md'), 'utf8');
  assert.match(rows, UPDATE_LINE, 'the installer-mode update fix is gone');
  assert.match(rows, /claude plugin update sw-ecosystem-agentic-harness@shopwareopenfoundations-sw-ecosystem/);
  assert.ok(rows.includes(`npx -y ${SPEC} apply --yes --config-only --agent claude-code --json`));
  assert.ok(rows.includes(`npx -y ${SPEC} uninstall --scope user --yes --json`));
});
